const History = require("../models/DealStageHistory");
const Deal = require("../models/Deal");
const AppError = require("./appError");
function baseline(deal) {
  return {
    company: deal.company,
    deal: deal._id,
    sequence: 0,
    kind: "baseline",
    previousStage: null,
    stage: deal.stage,
    actor: null,
    occurredAt: null,
  };
}
async function recordCreation(deal, actor, session) {
  await History.create(
    [{ ...baseline(deal), kind: "created", actor, occurredAt: deal.createdAt }],
    { session },
  );
}
async function changeStage(filter, stage, actor, session) {
  const deal = await Deal.findOne(filter).session(session);
  if (!deal) throw new AppError("Deal not found", 404);
  if (deal.stage === stage) return deal;
  if (["won", "lost"].includes(deal.stage) && ["won", "lost"].includes(stage))
    throw new AppError("Reopen before switching outcomes", 409);
  const previousStage = deal.stage,
    legacy = deal.stageSequence == null;
  deal.stage = stage;
  deal.stageSequence = (deal.stageSequence ?? 0) + 1;
  await deal.save({ session });
  if (legacy) await History.create([{ ...baseline(deal), stage: previousStage }], { session });
  await History.create(
    [
      {
        company: deal.company,
        deal: deal._id,
        sequence: deal.stageSequence,
        kind: "transition",
        previousStage,
        stage,
        actor,
        occurredAt: deal.closedAt ?? deal.updatedAt,
      },
    ],
    { session },
  );
  return deal;
}
module.exports = { baseline, recordCreation, changeStage };
