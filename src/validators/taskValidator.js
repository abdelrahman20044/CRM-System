const { z } = require("zod");

const createTaskSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, "Task title is required")
    .max(200, "Task title must be at most 200 characters")
    .trim(),
  description: z
    .string()
    .max(2000, "Description must be at most 2000 characters")
    .trim()
    .optional(),
  status: z.enum(["pending", "in-progress", "completed", "canceled"]).optional(),
  priority: z.enum(["low", "medium", "high", "urgent"]).optional(),
  dueDate: z
    .union([z.iso.date(), z.iso.datetime({ offset: true })])
    .pipe(z.coerce.date())
    .optional(),
  relatedTo: z.enum(["Contact", "Deal"]).optional(),
  relatedId: z
    .string()
    .regex(/^[0-9a-fA-F]{24}$/, "Invalid related ID format")
    .optional(),
});

// For PATCH — all fields become optional
const updateTaskSchema = createTaskSchema.partial().strict();

const changeTaskStatusSchema = z
  .object({
    status: z.enum(["pending", "in-progress", "completed", "canceled"], {
      message: "Invalid status value",
    }),
  })
  .strict();

const assignTaskSchema = z
  .object({
    assignedTo: z.string().regex(/^[0-9a-fA-F]{24}$/, "Invalid user ID format"),
  })
  .strict();

module.exports = {
  createTaskSchema,
  updateTaskSchema,
  changeTaskStatusSchema,
  assignTaskSchema,
};
