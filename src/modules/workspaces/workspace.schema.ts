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

export const updateMemberRoleParamsSchema = z.object({
  workspaceId: z.string().uuid("Invalid workspace ID format"),
  memberId: z.string().uuid("Invalid member ID format"),
});

export const updateMemberRoleSchema = z.object({
  role: z.nativeEnum(WorkspaceRole),
});

export type WorkspaceIdParams = z.infer<typeof workspaceIdParamsSchema>;
export type CreateWorkspaceInput = z.infer<typeof createWorkspaceSchema>;
export type AddWorkspaceMemberInput = z.infer<typeof addWorkspaceMemberSchema>;
export type UpdateMemberRoleParams = z.infer<
  typeof updateMemberRoleParamsSchema
>;
export type UpdateMemberRoleInput = z.infer<typeof updateMemberRoleSchema>;

