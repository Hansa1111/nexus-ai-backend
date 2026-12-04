import { TaskPriority } from "@prisma/client";
import { z } from "zod";

const nullableDateSchema = z
  .union([z.string().trim().min(1), z.date()])
  .transform((value) => (value instanceof Date ? value : new Date(value)))
  .refine((date) => !Number.isNaN(date.getTime()), "Invalid dueDate value")
  .nullable();

export const parseNotesSchema = z.object({
  workspaceId: z.string().uuid("Invalid workspace ID format"),
  boardId: z.string().uuid("Invalid board ID format"),
  meetingNotes: z
    .string()
    .trim()
    .min(10, "Meeting notes must be at least 10 characters")
    .max(20_000, "Meeting notes cannot exceed 20,000 characters"),
});

export const aiTaskInputSchema = z.object({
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
    .max(1000, "Estimated hours cannot exceed 1000")
    .default(1),
  suggestedAssigneeId: z
    .string()
    .uuid("Invalid suggestedAssigneeId format")
    .nullable()
    .optional(),
  assigneeId: z
    .string()
    .uuid("Invalid assigneeId format")
    .nullable()
    .optional(),
  dueDate: nullableDateSchema.optional(),
  dependsOnIndex: z
    .number()
    .int("dependsOnIndex must be an integer")
    .min(0, "dependsOnIndex must be non-negative")
    .nullable()
    .optional()
    .default(null),
});

export const bulkCreateTasksSchema = z.object({
  workspaceId: z.string().uuid("Invalid workspace ID format"),
  boardId: z.string().uuid("Invalid board ID format"),
  tasks: z
    .array(aiTaskInputSchema)
    .min(1, "At least one task is required")
    .max(50, "Cannot bulk-create more than 50 tasks at once"),
});

export const burnoutRadarParamsSchema = z.object({
  workspaceId: z.string().uuid("Invalid workspace ID format"),
});

// Zod schemas for validating structured JSON returned by Gemini
export const geminiParsedTasksResponseSchema = z.object({
  tasks: z.array(
    z.object({
      title: z.string().trim().min(1).max(200),
      description: z.string().trim().max(5000).default(""),
      priority: z.nativeEnum(TaskPriority),
      estimatedHours: z.number().min(0).max(1000),
      suggestedAssigneeId: z.string().nullable().default(null),
      dependsOnIndex: z.number().int().nullable().default(null),
    })
  ),
});

export const riskLevelSchema = z.enum(["LOW", "MEDIUM", "HIGH", "CRITICAL"]);

export const geminiBurnoutRadarResponseSchema = z.object({
  summary: z.string().trim().min(1),
  overloadedMembers: z.array(
    z.object({
      userId: z.string(),
      name: z.string(),
      riskLevel: riskLevelSchema,
      reason: z.string().trim().min(1),
    })
  ),
  bottlenecks: z.array(
    z.object({
      taskId: z.string(),
      taskTitle: z.string(),
      severity: riskLevelSchema,
      reason: z.string().trim().min(1),
    })
  ),
  suggestions: z.array(
    z.object({
      taskId: z.string(),
      taskTitle: z.string(),
      fromUserId: z.string().nullable(),
      toUserId: z.string(),
      reason: z.string().trim().min(1),
    })
  ),
});

export type ParseNotesInput = z.infer<typeof parseNotesSchema>;
export type BulkCreateTasksInput = z.infer<typeof bulkCreateTasksSchema>;
export type BurnoutRadarParams = z.infer<typeof burnoutRadarParamsSchema>;

