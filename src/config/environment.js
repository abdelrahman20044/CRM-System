const { z } = require("zod");
function origin(value) {
  try {
    return /^https?:\/\//.test(value) && new URL(value).origin === value;
  } catch {
    return false;
  }
}
const schema = z
  .object({
    NODE_ENV: z.enum(["production", "development", "test"]).default("development"),
    PORT: z.coerce.number().int().min(1).max(65535).default(3000),
    DATABASE: z.string().regex(/^mongodb(?:\+srv)?:\/\/[^\s/]+\/[^/?\s]+(?:\?\S*)?$/),
    DATABASE_PASSWORD: z.string().optional(),
    JWT_SECRET: z.string().trim().min(32),
    EXPIRES_IN: z.string().regex(/^[1-9]\d{0,3}[smhd]$/),
    JWT_COOKIE_EXPIRES_IN: z.coerce.number().int().min(1).max(3650),
    TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(5).default(0),
    FRONTEND_URL: z.string().refine(origin).optional(),
    CORS_ORIGINS: z
      .string()
      .refine((s) => !s || s.split(",").every((v) => origin(v.trim())))
      .optional(),
    EMAIL_USERNAME: z.string().optional(),
    EMAIL_PASSWORD: z.string().optional(),
    EMAIL_HOST: z
      .string()
      .regex(/^[\w.-]+$/)
      .optional(),
    EMAIL_PORT: z.coerce.number().int().min(1).max(65535).optional(),
    EMAIL_FROM: z.email().optional(),
  })
  .superRefine((v, ctx) => {
    const issue = (key) =>
      ctx.addIssue({ code: "custom", path: [key], message: "Missing or invalid setting" });
    if (v.DATABASE.includes("<db_password>") && !v.DATABASE_PASSWORD) issue("DATABASE_PASSWORD");
    if (v.EMAIL_USERNAME || v.EMAIL_PASSWORD) {
      for (const key of [
        "EMAIL_USERNAME",
        "EMAIL_PASSWORD",
        "EMAIL_HOST",
        "EMAIL_PORT",
        "EMAIL_FROM",
        "FRONTEND_URL",
      ])
        if (!v[key]) issue(key);
      if (v.NODE_ENV === "production" && !v.FRONTEND_URL?.startsWith("https://"))
        issue("FRONTEND_URL");
    }
  });
module.exports = function environment(input = process.env) {
  const result = schema.safeParse(input);
  if (!result.success)
    throw Error("Invalid settings: " + result.error.issues.map((i) => i.path.join(".")).join(", "));
  return result.data;
};
