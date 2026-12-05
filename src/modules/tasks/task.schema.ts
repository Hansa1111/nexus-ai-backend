import { TaskPriority } from "@prisma/client";
import { z } from "zod";

const nullableDateSchema = z
  .union([z.string().trim().min(1), z.date()])
  .transform((value) => (value instanceof Date ? value : new Date(value)))
  .refine((date) => !Number.isNaN(date.getTime()), "Invalid dueDate value")
  .nullable();

export const taskIdParamsSchema = z.object({
  taskId: z.string().uuid("Invalid task ID format"),
});

export const createTaskSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, "Task title is required")
    .max(200, "Task title must be at most 200 characters"),
  description: z
    .string()
    .trim()
    .max(5000, "Description must be at most 5000 characters")
    .nullable()
    .optional(),
  priority: z.nativeEnum(TaskPriority).default(TaskPriority.MEDIUM),
  estimatedHours: z
    .number()
    .min(0, "Estimated hours must be non-negative")
    .max(10000, "Estimated hours cannot exceed 10000")
    .default(0),
  dueDate: nullableDateSchema.optional(),
  columnId: z.string().uuid("Invalid column ID format"),
  assigneeId: z.string().uuid("Invalid assignee ID format").nullable().optional(),
  isAiGenerated: z.boolean().default(false),
  blockedByTaskId: z
    .string()
    .uuid("Invalid blocking task ID format")
    .nullable()
    .optional(),
});

export const updateTaskSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(1, "Task title cannot be empty")
      .max(200, "Task title must be at most 200 characters")
      .optional(),
    description: z
      .string()
      .trim()
      .max(5000, "Description must be at most 5000 characters")
      .nullable()
      .optional(),
    priority: z.nativeEnum(TaskPriority).optional(),
    estimatedHours: z
      .number()
      .min(0, "Estimated hours must be non-negative")
      .max(10000, "Estimated hours cannot exceed 10000")
      .optional(),
    dueDate: nullableDateSchema.optional(),
    assigneeId: z
      .string()
      .uuid("Invalid assignee ID format")
      .nullable()
      .optional(),
    blockedByTaskId: z
      .string()
      .uuid("Invalid blocking task ID format")
      .nullable()
      .optional(),
    columnId: z.string().uuid("Invalid column ID format").optional(),
    order: z
      .number()
      .int("Order must be an integer")
      .min(0, "Order must be non-negative")
      .optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: "At least one field must be provided to update a task",
  });

export const logTimeSchema = z.object({
  hours: z
    .number()
    .positive("Logged hours must be greater than 0")
    .max(240, "Cannot log more than 240 hours at once"),
});

export const createTaskCommentSchema = z.object({
  content: z
    .string()
    .trim()
    .min(1, "Comment cannot be empty")
    .max(2000, "Comment must be at most 2000 characters"),
});

export type TaskIdParams = z.infer<typeof taskIdParamsSchema>;
export type CreateTaskInput = z.infer<typeof createTaskSchema>;
export type UpdateTaskInput = z.infer<typeof updateTaskSchema>;
export type LogTimeInput = z.infer<typeof logTimeSchema>;
export type CreateTaskCommentInput = z.infer<typeof createTaskCommentSchema>;

