const User = require("./../models/User");
const mongoose = require("mongoose");
const Company = require("./../models/Company");
const catchAsync = require("./../utils/catchAsync");
const AppError = require("./../utils/appError");
const jwt = require("jsonwebtoken");
const crypto = require("crypto");
const sendEmail = require("./../utils/email");

const signToken = (user) => {
  return jwt.sign(
    {
      id: user._id,
      // Millisecond password state distinguishes tokens issued in the same second.
      pwdChangedAt: user.passwordChangedAt?.getTime() || 0,
    },
    process.env.JWT_SECRET,
    {
      expiresIn: process.env.EXPIRES_IN,
    },
  );
};
const createSendToken = (user, statusCode, res) => {
  const token = signToken(user);
  res.cookie("jwt", token, {
    expires: new Date(Date.now() + Number(process.env.JWT_COOKIE_EXPIRES_IN) * 86400000),
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
  });

  user.password = undefined;
  user.isActive = undefined;

  res.status(statusCode).json({
    status: "success",
    token,
    data: {
      user,
    },
  });
};

exports.register = catchAsync(async (req, res, next) => {
  // Check topology before writes: newer drivers may rewrite standalone errors
  // without retaining MongoDB's transaction error code.
  const topology = await mongoose.connection.db.admin().command({ hello: 1 });
  if (
    (!topology.setName && topology.msg !== "isdbgrid") ||
    topology.logicalSessionTimeoutMinutes == null
  ) {
    throw new AppError("Registration requires a MongoDB replica set", 503);
  }
  let user;
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      const [company] = await Company.create(
        [
          {
            name: req.body.companyName,
            address: req.body.companyAddress,
            email: req.body.companyEmail,
            phone: req.body.companyPhone,
          },
        ],
        { session },
      );
      [user] = await User.create(
        [
          {
            name: req.body.name,
            email: req.body.email,
            password: req.body.password,
            passwordConfirm: req.body.passwordConfirm,
            company: company._id,
            role: "owner",
          },
        ],
        { session },
      );
    });
  } catch (err) {
    // Never fall back to separate writes: standalone MongoDB cannot guarantee atomicity.
    if (err.code === 20) throw new AppError("Registration requires a MongoDB replica set", 503);
    throw err;
  } finally {
    await session.endSession();
  }
  createSendToken(user, 201, res);
});
exports.login = catchAsync(async (req, res, next) => {
  const { email, password } = req.body;
  const user = await User.findOne({ email }).select("+password");
  if (!user || !(await user.correctPassword(password, user.password))) {
    return next(new AppError("Invalid email or password", 401));
  }

  createSendToken(user, 200, res);
});
exports.forgotPassword = catchAsync(async (req, res, next) => {
  const { email } = req.body;
  const user = await User.findOne({ email });
  if (!user) {
    return next(new AppError("There is no user with that email address", 404));
  }
  const resetToken = user.createPasswordToken();
  await user.save({ validateBeforeSave: false });
  const frontendURL = process.env.FRONTEND_URL || "http://localhost:5173";
  const resetURL = `${frontendURL}/reset-password/${resetToken}`;
  const message = `Forgot your password? Please reset your password securely by clicking here: \n\n${resetURL}\n\nIf you didn't forget your password, please ignore this email.`;
  try {
    await sendEmail({
      email: user.email,
      subject: "Your password reset token (valid for 10 minutes)",
      message,
    });

    res.status(200).json({
      status: "success",
      message: "Token sent to email!",
    });
  } catch (err) {
    console.log("EMAIL ERROR:", err);
    ((user.passwordResetToken = undefined), (user.passwordResetExpires = undefined));
    await user.save({ validateBeforeSave: false });

    return next(new AppError("There was an error sending the email try again later!", 500));
  }
});
exports.resetPassword = catchAsync(async (req, res, next) => {
  const HashedToken = crypto.createHash("sha256").update(req.params.token).digest("hex");
  const user = await User.findOne({
    passwordResetToken: HashedToken,
    passwordResetExpires: { $gt: Date.now() },
  });

  if (!user) {
    return next(new AppError("Token invalid or expired", 400));
  }
  user.password = req.body.password;
  user.passwordConfirm = req.body.passwordConfirm;
  user.passwordResetToken = undefined;
  user.passwordResetExpires = undefined;
  // Keep validation/hash hooks, but consume the token with the same atomic
  // document update as the password change. Concurrent/replayed requests lose.
  user.$where = {
    passwordResetToken: HashedToken,
    $expr: { $gt: ["$passwordResetExpires", "$$NOW"] },
  };
  try {
    await user.save();
  } catch (err) {
    if (err.name === "DocumentNotFoundError") {
      throw new AppError("Token invalid or expired", 400);
    }
    throw err;
  }
  createSendToken(user, 200, res);
});
exports.me = catchAsync((req, res, next) => {
  res.status(200).json({
    status: "success",
    data: {
      user: req.user,
    },
  });
});

exports.updatePassword = catchAsync(async (req, res, next) => {
  const { passwordCurrent, password, passwordConfirm } = req.body;
  const user = await User.findById(req.user.id).select("+password");
  if (!(await user.correctPassword(passwordCurrent, user.password))) {
    return next(new AppError("Your current password is wrong", 401));
  }
  user.password = password;
  user.passwordConfirm = passwordConfirm;
  await user.save();
  createSendToken(user, 200, res);
});
