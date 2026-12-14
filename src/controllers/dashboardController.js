const Deal = require("../models/Deal");
const Contact = require("../models/Contact");
const Task = require("../models/Task");
const catchAsync = require("../utils/catchAsync");
const buildFilter = require("../utils/buildfilter");
const transaction = require("../utils/transaction");
const sales = require("../utils/sales");
exports.getDashboardStats = catchAsync(async (req, res) => {
  const filter = { ...buildFilter(req), ...sales.cohort(req.query) };
  const asOf = new Date();
  const data = await transaction(async (session) => {
    const totalContacts = await Contact.countDocuments(filter).session(session);
    const overdueTasks = await Task.countDocuments({
      ...filter,
      status: { $in: ["pending", "in-progress"] },
      dueDate: { $lt: asOf },
    }).session(session);
    const [{ counts, openByCurrency, wonByCurrency, cycle }] = await Deal.aggregate(
      sales.stats({ ...filter, archivedAt: null }),
    ).session(session);
    const byStage = Object.fromEntries(counts.map((row) => [row._id, row.count]));
    const wonDeals = byStage.won || 0,
      lostDeals = byStage.lost || 0,
      closed = wonDeals + lostDeals;
    const totalDeals = counts.reduce((n, row) => n + row.count, 0);
    return {
      asOf,
      totalContacts,
      overdueTasks,
      totalDeals,
      wonDeals,
      lostDeals,
      openDeals: totalDeals - closed,
      openByCurrency,
      wonByCurrency,
      winRate: closed ? wonDeals / closed : null,
      averageSalesCycleDays: cycle[0]?.days ?? null,
      salesCycleSampleSize: cycle[0]?.count ?? 0,
    };
  });
  res.json({ status: "success", data });
});
exports.getPipelineData = catchAsync(async (req, res) => {
  const filter = { ...buildFilter(req), ...sales.cohort(req.query), archivedAt: null };
  const pipeline = await Deal.aggregate(sales.pipeline(filter));
  res.json({ status: "success", data: { pipeline } });
});
