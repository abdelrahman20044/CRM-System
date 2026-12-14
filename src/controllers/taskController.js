const transaction = require("../utils/transaction");
const {
  lockActor,
  memberView,
  activeMember,
  restrictDelete,
  validateRelated,
} = require("../utils/validateRelated");
const Task = require("../models/Task");
const catchAsync = require("../utils/catchAsync");
const AppError = require("../utils/appError");
const APIFeatures = require("../utils/apiFeatures");
const buildFilter = require("../utils/buildfilter");

exports.getAllTasks = catchAsync(async (req, res, next) => {
  const query = buildFilter(req);
  const features = new APIFeatures(Task.find(query), req.query)
    .filter()
    .sort()
    .limitFields()
    .paginate();
  const tasks = await features.query.populate(memberView(req));
  res.status(200).json({
    status: "success",
    results: tasks.length,
    data: { tasks },
  });
});

exports.getTask = catchAsync(async (req, res, next) => {
  const filter = buildFilter(req, req.params.id);
  const task = await Task.findOne(filter).populate(memberView(req));
  if (!task) {
    return next(new AppError("No task found with this ID", 404));
  }
  res.status(200).json({
    status: "success",
    data: { task },
  });
});

exports.createTask = catchAsync(async (req, res) => {
  const task = await transaction(async (session) => {
    await lockActor(req, session);
    await validateRelated(req, session);
    return new Task({
      ...req.body,
      company: req.user.company._id,
      assignedTo: req.user._id,
      createdBy: req.user._id,
    }).save({ session });
  });
  res.status(201).json({ status: "success", data: { task } });
});
exports.updateTask = catchAsync(async (req, res) => {
  const task = await transaction(async (session) => {
    const current = await Task.findOne(buildFilter(req, req.params.id)).session(session);
    if (!current) throw new AppError("Record not found", 404);
    if (req.body.relatedTo !== undefined || req.body.relatedId !== undefined)
      await validateRelated(req, session, current);
    if (
      req.body.status &&
      current.status !== req.body.status &&
      ["completed", "canceled"].includes(current.status) &&
      ["completed", "canceled"].includes(req.body.status)
    )
      throw new AppError("Reopen before switching outcomes", 409);
    current.set(req.body);
    await current.save({ session });
    return current.populate({ ...memberView(req), options: { session } });
  });
  res.json({ status: "success", data: { task } });
});
exports.changeTaskStatus = exports.updateTask;
exports.assignTask = catchAsync(async (req, res) => {
  const task = await transaction(async (session) => {
    await lockActor(req, session);
    await activeMember(req, req.body.assignedTo, session);
    const current = await Task.findOneAndUpdate(
      buildFilter(req, req.params.id),
      { assignedTo: req.body.assignedTo },
      { new: true, runValidators: true, session },
    ).populate(memberView(req));
    if (!current) throw new AppError("Task not found", 404);
    return current;
  });
  res.json({ status: "success", data: { task } });
});

exports.deleteTask = catchAsync(async (req, res) => {
  await transaction(async (session) => {
    await lockActor(req, session);
    await restrictDelete(Task, buildFilter(req, req.params.id), session);
  });
  res.status(204).end();
});
