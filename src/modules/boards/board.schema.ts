import { z } from "zod";

export const boardIdParamsSchema = z.object({
  boardId: z.string().uuid("Invalid board ID format"),
});

export const createColumnSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, "Column title is required")
    .max(80, "Column title must be at most 80 characters"),
  order: z
    .number()
    .int("Order must be an integer")
    .min(0, "Order must be non-negative")
    .optional(),
});

export const boardColumnParamsSchema = z.object({
  boardId: z.string().uuid("Invalid board ID format"),
  columnId: z.string().uuid("Invalid column ID format"),
});

export type BoardIdParams = z.infer<typeof boardIdParamsSchema>;
export type BoardColumnParams = z.infer<typeof boardColumnParamsSchema>;
export type CreateColumnInput = z.infer<typeof createColumnSchema>;

