import { WorkspaceRole } from "@prisma/client";
import { Router } from "express";
import {
  authenticate,
  requireWorkspaceMember,
  requireWorkspaceRole,
  validate,
} from "../../middlewares";
import * as workspaceController from "./workspace.controller";
import {
  addWorkspaceMemberSchema,
  createWorkspaceSchema,
  updateMemberRoleParamsSchema,
  updateMemberRoleSchema,
  updateWorkspaceSchema,
  workspaceActivityParamsSchema,
  workspaceIdParamsSchema,
  workspaceMemberParamsSchema,
} from "./workspace.schema";

const workspaceRouter = Router();

workspaceRouter.use(authenticate);

workspaceRouter.post(
  "/",
  validate({ body: createWorkspaceSchema }),
  workspaceController.createWorkspace
);

workspaceRouter.get("/", workspaceController.listWorkspaces);

workspaceRouter.get(
  "/:workspaceId",
  validate({ params: workspaceIdParamsSchema }),
  requireWorkspaceMember,
  workspaceController.getWorkspaceById
);

workspaceRouter.patch(
  "/:workspaceId",
  validate({
    params: workspaceIdParamsSchema,
    body: updateWorkspaceSchema,
  }),
  requireWorkspaceRole(WorkspaceRole.ADMIN),
  workspaceController.updateWorkspace
);

workspaceRouter.delete(
  "/:workspaceId",
  validate({ params: workspaceIdParamsSchema }),
  requireWorkspaceRole(WorkspaceRole.ADMIN),
  workspaceController.deleteWorkspace
);

workspaceRouter.post(
  "/:workspaceId/members",
  validate({
    params: workspaceIdParamsSchema,
    body: addWorkspaceMemberSchema,
  }),
  requireWorkspaceRole(WorkspaceRole.ADMIN, WorkspaceRole.MANAGER),
  workspaceController.addMember
);

workspaceRouter.patch(
  "/:workspaceId/members/:memberId/role",
  validate({
    params: updateMemberRoleParamsSchema,
    body: updateMemberRoleSchema,
  }),
  requireWorkspaceRole(WorkspaceRole.ADMIN),
  workspaceController.updateMemberRole
);

workspaceRouter.delete(
  "/:workspaceId/members/:memberId",
  validate({ params: workspaceMemberParamsSchema }),
  requireWorkspaceRole(WorkspaceRole.ADMIN),
  workspaceController.removeMember
);

workspaceRouter.delete(
  "/:workspaceId/activities/:activityId",
  validate({ params: workspaceActivityParamsSchema }),
  requireWorkspaceRole(WorkspaceRole.ADMIN, WorkspaceRole.MANAGER),
  workspaceController.deleteActivity
);

workspaceRouter.delete(
  "/:workspaceId/activities",
  validate({ params: workspaceIdParamsSchema }),
  requireWorkspaceRole(WorkspaceRole.ADMIN, WorkspaceRole.MANAGER),
  workspaceController.clearActivities
);

export { workspaceRouter };
