const transaction = require("../utils/transaction");
const { lockActor, memberView, validateRelated } = require("../utils/validateRelated");
const Activity = require("../models/Activity");
const catchAsync = require("../utils/catchAsync");
const AppError = require("../utils/appError");
const APIFeatures = require("../utils/apiFeatures");
const buildFilter = require("../utils/buildfilter");

exports.getAllActivities = catchAsync(async (req, res, next) => {
  const query = buildFilter(req, undefined, "performedBy");

  const features = new APIFeatures(Activity.find(query), req.query)
    .filter()
    .sort()
    .limitFields()
    .paginate();

  const activities = await features.query.populate(memberView(req, "performedBy"));

  res.status(200).json({
    status: "success",
    results: activities.length,
    data: { activities },
  });
});

exports.getActivity = catchAsync(async (req, res, next) => {
  const filter = buildFilter(req, req.params.id, "performedBy");
  const activity = await Activity.findOne(filter).populate(memberView(req, "performedBy"));

  if (!activity) {
    return next(new AppError("No activity found with this ID", 404));
  }

  res.status(200).json({
    status: "success",
    data: { activity },
  });
});

exports.createActivity = catchAsync(async (req, res) => {
  const activity = await transaction(async (session) => {
    await lockActor(req, session);
    await validateRelated(req, session);
    return new Activity({
      ...req.body,
      company: req.user.company._id,
      performedBy: req.user._id,
    }).save({ session });
  });
  res.status(201).json({ status: "success", data: { activity } });
});
exports.updateActivity = catchAsync(async (req, res) => {
  const activity = await transaction(async (session) => {
    const current = await Activity.findOne(buildFilter(req, req.params.id, "performedBy")).session(
      session,
    );
    if (!current) throw new AppError("Record not found", 404);
    if (req.body.relatedTo !== undefined || req.body.relatedId !== undefined)
      await validateRelated(req, session, current);

    current.set(req.body);
    await current.save({ session });
    return current.populate({ ...memberView(req, "performedBy"), options: { session } });
  });
  res.json({ status: "success", data: { activity } });
});
exports.deleteActivity = catchAsync(async (req, res, next) => {
  const filter = buildFilter(req, req.params.id, "performedBy");
  const activity = await transaction(async (session) => {
    await lockActor(req, session);
    return Activity.findOneAndDelete(filter, { session });
  });

  if (!activity) {
    return next(new AppError("No activity found with this ID", 404));
  }

  res.status(204).json({
    status: "success",
    data: null,
  });
});
