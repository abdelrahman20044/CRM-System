const jwt = require("jsonwebtoken");
const cookie = require("cookie");
const User = require("../models/User");
const catchAsync = require("../utils/catchAsync");
const AppError = require("../utils/appError");
const { promisify } = require("util");
exports.protect = catchAsync(async (req, res, next) => {
  // 1. Get token from header or cookie
  let token;
  if (req.headers.authorization && req.headers.authorization.startsWith("Bearer")) {
    token = req.headers.authorization.split(" ")[1];
  } else if (req.headers.cookie) {
    token = cookie.parse(req.headers.cookie).jwt;
  }

  if (!token) {
    return next(new AppError("You are not logged in. Please log in to get access.", 401));
  }

  // 2. Verify token
  const decoded = await promisify(jwt.verify)(token, process.env.JWT_SECRET);

  // 3. Check if user still exists
  const currentUser = await User.findById(decoded.id).populate("company");
  if (!currentUser || !currentUser.company) {
    return next(new AppError("The user belonging to this token no longer exists.", 401));
  }

  // 4. Check if user changed password after token was issued
  if (
    (decoded.version ?? 0) !== currentUser.sessionVersion ||
    currentUser.changedPasswordAfter(decoded.iat, decoded.pwdChangedAt)
  ) {
    return next(new AppError("User recently changed password. Please log in again.", 401));
  }

  // 5. Grant access
  req.user = currentUser;
  next();
});

exports.restrictedTo = (...roles) => {
  return (req, res, next) => {
    if (!roles.includes(req.user.role)) {
      return next(new AppError("you are not allowed to do this", 403));
    }
    next();
  };
};
