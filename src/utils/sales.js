const History = require("../models/DealStageHistory");
const AppError = require("./appError");
const { z } = require("zod");
const date = z
  .union([z.iso.date(), z.iso.datetime({ offset: true })])
  .transform((value) => new Date(value));
function cohort(query) {
  const parsed = z.strictObject({ from: date.optional(), to: date.optional() }).safeParse(query);
  if (!parsed.success) throw new AppError("Invalid reporting range", 400);
  const { from, to } = parsed.data;
  if (from && to && from >= to) throw new AppError("from must precede to", 400);
  return from || to ? { createdAt: { ...(from && { $gte: from }), ...(to && { $lt: to }) } } : {};
}
const money = { $toDecimal: { $toString: "$value" } };
const open = { stage: { $in: ["lead", "qualified", "proposal"] } };
function byCurrency(match, average = false) {
  return [
    { $match: match },
    {
      $group: {
        _id: "$currency",
        count: { $sum: 1 },
        value: { $sum: money },
        ...(average && { mean: { $avg: money } }),
      },
    },
    { $sort: { _id: 1 } },
    {
      $project: {
        _id: 0,
        currency: "$_id",
        count: 1,
        value: { $toString: "$value" },
        ...(average && { average: { $toString: { $round: ["$mean", 2] } } }),
      },
    },
  ];
}
function pipeline(filter) {
  return [
    { $match: filter },
    {
      $group: {
        _id: { stage: "$stage", currency: "$currency" },
        count: { $sum: 1 },
        totalValue: { $sum: money },
      },
    },
    { $sort: { "_id.stage": 1, "_id.currency": 1 } },
    {
      $project: {
        _id: 0,
        stage: "$_id.stage",
        currency: "$_id.currency",
        count: 1,
        totalValue: { $toString: "$totalValue" },
      },
    },
  ];
}
// Only compare an observed open creation with the current observed win.
function event(sequence, kind, as) {
  return {
    $lookup: {
      from: History.collection.name,
      let: { company: "$company", deal: "$_id", seq: sequence },
      pipeline: [
        {
          $match: {
            kind,
            $expr: {
              $and: [
                { $eq: ["$company", "$$company"] },
                { $eq: ["$deal", "$$deal"] },
                { $eq: ["$sequence", "$$seq"] },
              ],
            },
          },
        },
        { $project: { stage: 1, occurredAt: 1 } },
      ],
      as,
    },
  };
}
function stats(filter) {
  return [
    { $match: filter },
    {
      $facet: {
        counts: [{ $group: { _id: "$stage", count: { $sum: 1 } } }],
        openByCurrency: byCurrency(open),
        wonByCurrency: byCurrency({ stage: "won" }, true),
        cycle: [
          { $match: { stage: "won", stageSequence: { $gt: 0 } } },
          event(0, "created", "start"),
          { $unwind: "$start" },
          { $match: { "start.stage": open.stage } },
          event("$stageSequence", "transition", "finish"),
          { $unwind: "$finish" },
          {
            $match: {
              "finish.stage": "won",
              $expr: { $gte: ["$finish.occurredAt", "$start.occurredAt"] },
            },
          },
          {
            $group: {
              _id: null,
              count: { $sum: 1 },
              days: {
                $avg: {
                  $divide: [{ $subtract: ["$finish.occurredAt", "$start.occurredAt"] }, 86400000],
                },
              },
            },
          },
        ],
      },
    },
  ];
}
module.exports = { cohort, pipeline, stats };
