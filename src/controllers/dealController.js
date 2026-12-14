const transaction = require("../utils/transaction");
const {
  lockActor,
  memberView,
  activeMember,
  restrictDelete,
  lockTarget,
} = require("../utils/validateRelated");
const { baseline, recordCreation, changeStage } = require("../utils/dealHistory");
const History = require("../models/DealStageHistory");
const Deal = require("../models/Deal");
const Contact = require("../models/Contact");
const AppError = require("../utils/appError");
const catchAsync = require("../utils/catchAsync");
const APIFeatures = require("../utils/apiFeatures");
const buildFilter = require("../utils/buildfilter");

function contactView(req) {
  return { path: "contact", select: "name status", match: { company: req.user.company._id } };
}
function dealFilter(req, id) {
  return { ...buildFilter(req, id), archivedAt: null };
}

exports.getAllDeals = catchAsync(async (req, res, next) => {
  const query = dealFilter(req);

  const features = new APIFeatures(Deal.find(query), req.query)
    .filter()
    .sort()
    .limitFields()
    .paginate();

  const deals = await features.query.populate(memberView(req)).populate(contactView(req));

  res.status(200).json({
    status: "success",
    results: deals.length,
    data: { deals },
  });
});

exports.getDeal = catchAsync(async (req, res, next) => {
  const filter = dealFilter(req, req.params.id);

  const deal = await Deal.findOne(filter).populate(memberView(req)).populate(contactView(req));

  if (!deal) {
    return next(new AppError("No deal found with this ID", 404));
  }

  res.status(200).json({
    status: "success",
    data: { deal },
  });
});

exports.createDeal = catchAsync(async (req, res) => {
  const deal = await transaction(async (session) => {
    await lockActor(req, session);
    if (!(await lockTarget(Contact, buildFilter(req, req.body.contact), session)))
      throw new AppError("Invalid contact for your company", 400);
    const deal = new Deal({
      ...req.body,
      company: req.user.company._id,
      assignedTo: req.user._id,
      stageSequence: 0,
    });
    await deal.save({ session });
    await recordCreation(deal, req.user._id, session);
    return deal;
  });
  res.status(201).json({ status: "success", data: { deal } });
});
exports.getDealHistory = catchAsync(async (req, res) => {
  if (Object.keys(req.query).some((k) => !["page", "limit"].includes(k)))
    throw new AppError("History supports only page and limit", 400);
  const { skip, limit } = APIFeatures.pagination(req.query);
  const history = await transaction(async (session) => {
    const deal = await Deal.findOne(dealFilter(req, req.params.id)).session(session);
    if (!deal) throw new AppError("Deal not found", 404);
    if (deal.stageSequence == null) return skip ? [] : [baseline(deal)];
    return History.find({ company: deal.company, deal: deal._id })
      .sort("sequence")
      .skip(skip)
      .limit(limit)
      .session(session);
  });
  res.json({ status: "success", results: history.length, data: { history } });
});
exports.updateDeal = catchAsync(async (req, res, next) => {
  const filter = dealFilter(req, req.params.id);

  // req.body is already whitelisted by Zod (no company/assignedTo/contact/stage possible)
  const deal = await Deal.findOneAndUpdate(filter, req.body, {
    new: true,
    runValidators: true,
  })
    .populate(memberView(req))
    .populate(contactView(req));

  if (!deal) {
    return next(new AppError("No deal found with that ID", 404));
  }

  res.status(200).json({
    status: "success",
    data: { deal },
  });
});

exports.changeDealStage = catchAsync(async (req, res) => {
  const deal = await transaction(async (session) => {
    const current = await changeStage(
      dealFilter(req, req.params.id),
      req.body.stage,
      req.user._id,
      session,
    );
    await current.populate({ ...memberView(req), options: { session } });
    await current.populate({ ...contactView(req), options: { session } });
    return current;
  });
  res.json({ status: "success", data: { deal } });
});
exports.assignDeal = catchAsync(async (req, res) => {
  const deal = await transaction(async (session) => {
    await lockActor(req, session);
    await activeMember(req, req.body.assignedTo, session);
    const current = await Deal.findOneAndUpdate(
      dealFilter(req, req.params.id),
      { assignedTo: req.body.assignedTo },
      { new: true, runValidators: true, session },
    );
    if (!current) throw new AppError("Deal not found", 404);
    await current.populate({ ...memberView(req), options: { session } });
    await current.populate({ ...contactView(req), options: { session } });

    return current;
  });
  res.json({ status: "success", data: { deal } });
});

exports.deleteDeal = catchAsync(async (req, res) => {
  await transaction(async (session) => {
    await lockActor(req, session);
    await restrictDelete(Deal, dealFilter(req, req.params.id), session);
  });
  res.status(204).end();
});
