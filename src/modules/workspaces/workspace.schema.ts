import { WorkspaceRole } from "@prisma/client";
import { z } from "zod";

export const workspaceIdParamsSchema = z.object({
  workspaceId: z.string().uuid("Invalid workspace ID format"),
});

export const createWorkspaceSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Workspace name must be at least 2 characters")
    .max(100, "Workspace name must be at most 100 characters"),
  description: z
    .string()
    .trim()
    .max(500, "Description must be at most 500 characters")
    .optional(),
});

export const addWorkspaceMemberSchema = z.object({
  email: z
    .string()
    .trim()
    .email("Please provide a valid email address")
    .transform((value) => value.toLowerCase()),
  role: z.nativeEnum(WorkspaceRole).default(WorkspaceRole.MEMBER),
});

export const updateWorkspaceSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, "Workspace name must be at least 2 characters")
      .max(100, "Workspace name must be at most 100 characters")
      .optional(),
    description: z
      .string()
      .trim()
      .max(500, "Description must be at most 500 characters")
      .nullable()
      .optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: "At least one field (name or description) must be provided",
  });

export const workspaceMemberParamsSchema = z.object({
  workspaceId: z.string().uuid("Invalid workspace ID format"),
  memberId: z.string().uuid("Invalid member ID format"),
});

export const workspaceActivityParamsSchema = z.object({
  workspaceId: z.string().uuid("Invalid workspace ID format"),
  activityId: z.string().uuid("Invalid activity ID format"),
});

export const updateMemberRoleParamsSchema = workspaceMemberParamsSchema;

export const updateMemberRoleSchema = z.object({
  role: z.nativeEnum(WorkspaceRole),
});

export type WorkspaceIdParams = z.infer<typeof workspaceIdParamsSchema>;
export type CreateWorkspaceInput = z.infer<typeof createWorkspaceSchema>;
export type UpdateWorkspaceInput = z.infer<typeof updateWorkspaceSchema>;
export type AddWorkspaceMemberInput = z.infer<typeof addWorkspaceMemberSchema>;
export type WorkspaceMemberParams = z.infer<typeof workspaceMemberParamsSchema>;
export type WorkspaceActivityParams = z.infer<
  typeof workspaceActivityParamsSchema
>;
export type UpdateMemberRoleParams = z.infer<
  typeof updateMemberRoleParamsSchema
>;
export type UpdateMemberRoleInput = z.infer<typeof updateMemberRoleSchema>;

