const AppError = require("../utils/appError");

module.exports = {
  origin(origin, callback) {
    const trusted = new Set(
      [
        process.env.NODE_ENV !== "production" && "http://localhost:5173",
        process.env.FRONTEND_URL,
        ...(process.env.CORS_ORIGINS || "").split(",").map((value) => value.trim()),
      ].filter(Boolean),
    );
    if (!origin || trusted.has(origin)) return callback(null, true);
    return callback(new AppError("Not allowed by CORS", 403));
  },
  methods: ["GET", "POST", "PATCH", "PUT", "DELETE"],
  allowedHeaders: ["Content-Type", "Authorization"],
  credentials: true,
};
