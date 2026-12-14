const express = require("express");
const morgan = require("morgan");
const cors = require("cors");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const xss = require("xss-clean");
const mongoSanitize = require("express-mongo-sanitize");
const hpp = require("hpp");
const app = express();
app.set("trust proxy", Number(process.env.TRUST_PROXY_HOPS || 0));
const authRouter = require("./routes/authRoutes");
const contactRouter = require("./routes/contactRoutes");
const dealRouter = require("./routes/dealRoutes");
const dashboardRouter = require("./routes/dashboardRoutes");
const userRouter = require("./routes/userRoutes");
const taskRouter = require("./routes/taskRoutes");
const activityRouter = require("./routes/activityRoutes");
const globalErrorHandler = require("./controllers/errorController");
const AppError = require("./utils/appError");
const connectDB = require("./config/db");

// Apply one explicit CORS policy to requests and preflights, before database work.
app.use(cors(require("./config/cors")));

app.use((req, res, next) => {
  connectDB()
    .then(() => next())
    .catch(next);
});

// Set security HTTP headers
app.use(helmet());

// Development logging
if (process.env.NODE_ENV === "development") {
  app.use(morgan(":method :status :response-time ms"));
}

// Limiting requests from same API (skip in test environment)
if (process.env.NODE_ENV !== "test") {
  const limiter = rateLimit({
    max: 300,
    windowMs: 60 * 60 * 1000, // 1 hour
    message: { status: "fail", message: "Too many requests" },
  });
  app.use("/api", limiter);
}
// Body parser
app.use(express.json({ limit: "10kb" }));

// Reject ambiguous parameters before sanitizers or hpp can silently alter them.
app.use((req, res, next) => {
  const names = new Set(),
    scalars = new Set(),
    ranges = new Set();
  for (const [key] of new URLSearchParams(req.originalUrl.split("?").slice(1).join("?"))) {
    const base = key.split("[")[0];
    if (key === base) scalars.add(base);
    else ranges.add(base);
    if (
      names.size >= 40 ||
      (scalars.has(base) && ranges.has(base)) ||
      names.has(key) ||
      !/^\w+(?:\[(gt|gte|lt|lte)\])?$/.test(key) ||
      ["__proto__", "constructor", "prototype"].includes(base)
    )
      return next(new AppError("Invalid query parameters", 400));
    names.add(key);
  }
  next();
});
// Data sanitization against NoSQL query injection
app.use(mongoSanitize());

// Data sanitization against XSS
app.use(xss());

// Prevent parameter pollution
app.use(
  hpp({
    whitelist: [],
  }),
);

// Route handlers

app.get("/", (req, res) => {
  res.status(200).json({
    status: "success",
    message: "CRM API is running",
  });
});

app.get("/health", (req, res) => {
  res.status(200).json({ status: "success" });
});

app.use("/api/v1/auth", authRouter);
app.use("/api/v1/users", userRouter);
app.use("/api/v1/contacts", contactRouter);
app.use("/api/v1/deals", dealRouter);
app.use("/api/v1/dashboard", dashboardRouter);
app.use("/api/v1/tasks", taskRouter);
app.use("/api/v1/activities", activityRouter);

app.all("*", (req, res, next) => {
  next(new AppError("Route not found", 404));
});
app.use(globalErrorHandler);

module.exports = app;
