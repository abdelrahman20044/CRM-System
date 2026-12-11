const validateRelated = require("../utils/validateRelated");
const Activity = require("../models/Activity");
const catchAsync = require("../utils/catchAsync");
const AppError = require("../utils/appError");
const APIFeatures = require("../utils/apiFeatures");
const buildFilter = require("../utils/buildfilter");

exports.getAllActivities = catchAsync(async (req, res, next) => {
  const query = buildFilter(req, undefined, "performedBy");

  // Optional: filter by related entity  ?relatedTo=Deal&relatedId=664a...
  if (req.query.relatedTo) query.relatedTo = req.query.relatedTo;
  if (req.query.relatedId) query.relatedId = req.query.relatedId;

  const features = new APIFeatures(Activity.find(query), req.query)
    .filter()
    .sort()
    .limitFields()
    .paginate();

  const activities = await features.query.populate("performedBy", "name email");

  res.status(200).json({
    status: "success",
    results: activities.length,
    data: { activities },
  });
});

exports.getActivity = catchAsync(async (req, res, next) => {
  const filter = buildFilter(req, req.params.id, "performedBy");
  const activity = await Activity.findOne(filter).populate("performedBy", "name email");

  if (!activity) {
    return next(new AppError("No activity found with this ID", 404));
  }

  res.status(200).json({
    status: "success",
    data: { activity },
  });
});

exports.createActivity = catchAsync(async (req, res, next) => {
  await validateRelated(req);
  // req.body is already validated & whitelisted by Zod
  const activity = await Activity.create({
    ...req.body,
    company: req.user.company,
    performedBy: req.user._id,
  });

  res.status(201).json({
    status: "success",
    data: { activity },
  });
});

exports.updateActivity = catchAsync(async (req, res, next) => {
  const filter = buildFilter(req, req.params.id, "performedBy");
  if (req.body.relatedTo !== undefined || req.body.relatedId !== undefined) {
    const current = await Activity.findOne(filter);
    if (!current) return next(new AppError("Record not found", 404));
    await validateRelated(req, current);
  }

  // req.body is already whitelisted by Zod (no company/performedBy possible)
  const activity = await Activity.findOneAndUpdate(filter, req.body, {
    new: true,
    runValidators: true,
  }).populate("performedBy", "name email");

  if (!activity) {
    return next(new AppError("No activity found with this ID", 404));
  }

  res.status(200).json({
    status: "success",
    data: { activity },
  });
});

exports.deleteActivity = catchAsync(async (req, res, next) => {
  const filter = buildFilter(req, req.params.id, "performedBy");
  const activity = await Activity.findOneAndDelete(filter);

  if (!activity) {
    return next(new AppError("No activity found with this ID", 404));
  }

  res.status(204).json({
    status: "success",
    data: null,
  });
});
