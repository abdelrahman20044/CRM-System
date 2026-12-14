const transaction = require("../utils/transaction");
const { lockTarget } = require("../utils/validateRelated");
async function lockActor(req, session) {
  if (
    !(await lockTarget(
      User,
      { _id: req.user._id, company: req.user.company._id, isActive: true, role: req.user.role },
      session,
    ))
  )
    throw new AppError("Permissions changed", 403);
}
const User = require("../models/User");
const AppError = require("../utils/appError");
const catchAsync = require("../utils/catchAsync");
const APIFeatures = require("../utils/apiFeatures");

const buildUserFilter = (req, userId) => {
  const filter = { company: req.user.company };

  if (userId) filter._id = userId;

  return filter;
};

exports.getAllUsers = catchAsync(async (req, res, next) => {
  const query = buildUserFilter(req);
  const features = new APIFeatures(
    User.find(query).setOptions({ includeInactive: true }).select("+isActive"),
    req.query,
  )
    .filter()
    .sort()
    .limitFields()
    .paginate();
  const users = await features.query;
  res.status(200).json({
    status: "success",
    results: users.length,
    data: { users },
  });
});
exports.getUser = catchAsync(async (req, res, next) => {
  const filter = buildUserFilter(req, req.params.id);
  const user = await User.findOne(filter).setOptions({ includeInactive: true }).select("+isActive");
  if (!user) {
    return next(new AppError("No user found with this ID", 404));
  }

  res.status(200).json({
    status: "success",
    data: { user },
  });
});

exports.createUser = catchAsync(async (req, res, next) => {
  // req.body is already validated & whitelisted by Zod
  // Zod's enum only allows admin/manager/sales_rep (owner is impossible)

  if (req.user.role === "admin" && req.body.role === "admin") {
    return next(new AppError("Admins cannot create other admins", 403));
  }

  const user = await transaction(async (session) => {
    await lockActor(req, session);
    return new User({ ...req.body, company: req.user.company._id }).save({ session });
  });

  user.password = undefined;

  res.status(201).json({
    status: "success",
    data: { user },
  });
});

exports.updateUser = catchAsync(async (req, res, next) => {
  // req.body is already whitelisted by Zod (no password/company fields possible)
  // Zod's enum only allows admin/manager/sales_rep (owner is impossible)

  const filter = buildUserFilter(req, req.params.id);
  const user = await transaction(async (session) => {
    await lockActor(req, session);
    const target = await User.findOne(filter)
      .session(session)
      .setOptions({ includeInactive: true });
    if (!target) throw new AppError("User not found in your company", 404);
    if (target.role === "owner" && (req.body.role || req.user.role !== "owner")) {
      throw new AppError("Cannot modify the owner", 403);
    }
    if (req.user.role === "admin" && (target.role === "admin" || req.body.role === "admin")) {
      throw new AppError("Admins cannot modify admins or promote users to admin", 403);
    }
    const change = { $set: req.body };
    if (req.body.email && req.body.email !== target.email) {
      change.$inc = { sessionVersion: 1 };
      change.$unset = { passwordResetToken: 1, passwordResetExpires: 1 };
    }
    return User.findOneAndUpdate(filter, change, {
      session,
      new: true,
      runValidators: true,
      includeInactive: true,
    });
  });

  if (!user) {
    return next(new AppError("User not found in your company", 404));
  }

  res.status(200).json({
    status: "success",
    data: { user },
  });
});
exports.deleteUser = catchAsync(async (req, res, next) => {
  const filter = buildUserFilter(req, req.params.id);
  const user = await User.findOne(filter);

  if (!user) {
    return next(new AppError("User not found in your company", 404));
  }

  if (user.role === "owner") {
    return next(new AppError("Cannot deactivate owner", 400));
  }

  const result = await User.updateOne(
    { ...filter, isActive: true, role: { $ne: "owner" } },
    {
      $set: { isActive: false },
      $inc: { sessionVersion: 1 },
      $unset: { passwordResetToken: 1, passwordResetExpires: 1 },
    },
  );
  if (!result.matchedCount) throw new AppError("Account changed", 409);

  res.status(204).json({
    status: "success",
    data: null,
  });
});

exports.activateUser = catchAsync(async (req, res, next) => {
  const filter = buildUserFilter(req, req.params.id);

  if (req.user.role === "admin") filter.role = { $nin: ["owner", "admin"] };
  const user = await transaction(async (session) => {
    await lockActor(req, session);
    return User.findOneAndUpdate(
      filter,
      { isActive: true },
      {
        new: true,
        session,
        includeInactive: true,
      },
    ).select("+isActive");
  });

  if (!user) {
    return next(new AppError("User not found in your company", 404));
  }

  res.status(200).json({
    status: "success",
    data: { user },
  });
});
