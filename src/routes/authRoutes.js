const express = require("express");
const router = express.Router();
const {
  register,
  login,
  forgotPassword,
  resetPassword,
  updatePassword,
  me,
} = require("./../controllers/authController");
const { protect } = require("./../middlewares/auth");
const validate = require("./../middlewares/validate");
const {
  registerSchema,
  loginSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
  updatePasswordSchema,
} = require("./../validators/authValidator");

if (process.env.NODE_ENV !== "test") {
  const rateLimit = require("express-rate-limit");
  const limit = (max) =>
    rateLimit({
      windowMs: 15 * 60000,
      limit: max,
      standardHeaders: true,
      legacyHeaders: false,
      message: { status: "fail", message: "Too many attempts. Try again later." },
    });
  router.use("/register", limit(5));
  router.use(["/login", "/updatePassword"], limit(20));
  router.use(["/forgotPassword", "/resetPassword"], limit(10));
}
router.post("/register", validate(registerSchema), register);
router.post("/login", validate(loginSchema), login);
router.post("/forgotPassword", validate(forgotPasswordSchema), forgotPassword);
router.patch("/resetPassword/:token", validate(resetPasswordSchema), resetPassword);
router.get("/me", protect, me);
router.patch("/updatePassword", protect, validate(updatePasswordSchema), updatePassword);

module.exports = router;
