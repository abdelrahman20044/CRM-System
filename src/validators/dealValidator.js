const { z } = require("zod");

const createDealSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, "Deal title is required")
    .max(120, "Deal title must be at most 120 characters")
    .trim(),
  value: z.number().min(0).max(9999999999999.99).multipleOf(0.01).optional(),
  currency: z
    .string()
    .trim()
    .toUpperCase()
    .pipe(z.enum(require("../utils/currencies")))
    .optional(),
  stage: z.enum(["lead", "qualified", "proposal", "won", "lost"]).optional(),
  expectedCloseDate: z
    .union([z.iso.date(), z.iso.datetime({ offset: true })])
    .pipe(z.coerce.date())
    .optional(),
  notes: z.string().max(2000, "Notes must be at most 2000 characters").trim().optional(),
  contact: z.string().regex(/^[0-9a-fA-F]{24}$/, "Invalid contact ID format"),
});

// For PATCH — same fields as create, minus contact & stage (those have dedicated endpoints)
const updateDealSchema = createDealSchema.omit({ contact: true, stage: true }).partial().strict();

const changeDealStageSchema = z
  .object({
    stage: z.enum(["lead", "qualified", "proposal", "won", "lost"], {
      message: "Invalid stage value",
    }),
  })
  .strict();

const assignDealSchema = z
  .object({
    assignedTo: z.string().regex(/^[0-9a-fA-F]{24}$/, "Invalid user ID format"),
  })
  .strict();

module.exports = {
  createDealSchema,
  updateDealSchema,
  changeDealStageSchema,
  assignDealSchema,
};
