const { z } = require("zod");

const createContactSchema = z.object({
  name: z.string().trim().min(1, "Contact name is required"),
  email: z.string().email("Please provide a valid email").toLowerCase().trim().optional(),
  phone: z.string().trim().optional(),
  source: z.enum(["website", "facebook", "referral", "cold_call", "other"]).optional(),
  status: z.enum(["new", "contacted", "qualified", "lost"]).optional(),
  notes: z.string().optional(),
});

// For PATCH — all fields become optional
const updateContactSchema = createContactSchema.partial().strict();

const assignContactSchema = z
  .object({
    assignedTo: z.string().regex(/^[0-9a-fA-F]{24}$/, "Invalid user ID format"),
  })
  .strict();

module.exports = {
  createContactSchema,
  updateContactSchema,
  assignContactSchema,
};
