import { Request, Response } from "express";
import { AppError, asyncHandler } from "../../utils";
import {
  AddWorkspaceMemberInput,
  CreateWorkspaceInput,
  UpdateMemberRoleInput,
  UpdateMemberRoleParams,
  UpdateWorkspaceInput,
  WorkspaceActivityParams,
  WorkspaceIdParams,
  WorkspaceMemberParams,
} from "./workspace.schema";
import * as workspaceService from "./workspace.service";

export const createWorkspace = asyncHandler(
  async (req: Request, res: Response) => {
    if (!req.user) {
      throw AppError.unauthorized();
    }

    const input = req.body as CreateWorkspaceInput;
    const workspace = await workspaceService.createWorkspace(
      req.user.id,
      input
    );

    res.status(201).json({
      success: true,
      data: { workspace },
    });
  }
);

export const listWorkspaces = asyncHandler(
  async (req: Request, res: Response) => {
    if (!req.user) {
      throw AppError.unauthorized();
    }

    const workspaces = await workspaceService.listUserWorkspaces(req.user.id);

    res.status(200).json({
      success: true,
      data: { workspaces },
    });
  }
);

export const getWorkspaceById = asyncHandler(
  async (req: Request, res: Response) => {
    if (!req.user || !req.workspaceRole) {
      throw AppError.forbidden();
    }

    const { workspaceId } = req.validated?.params as WorkspaceIdParams;
    const workspace = await workspaceService.getWorkspaceDetails(
      workspaceId,
      req.workspaceRole
    );

    res.status(200).json({
      success: true,
      data: { workspace },
    });
  }
);

export const addMember = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user || !req.workspaceRole) {
    throw AppError.forbidden();
  }

  const { workspaceId } = req.validated?.params as WorkspaceIdParams;
  const input = req.body as AddWorkspaceMemberInput;

  const member = await workspaceService.addWorkspaceMember(
    workspaceId,
    req.user.id,
    req.workspaceRole,
    input
  );

  res.status(201).json({
    success: true,
    data: { member },
  });
});

export const updateMemberRole = asyncHandler(
  async (req: Request, res: Response) => {
    if (!req.user) {
      throw AppError.unauthorized();
    }

    const { workspaceId, memberId } = req.validated
      ?.params as UpdateMemberRoleParams;
    const input = req.body as UpdateMemberRoleInput;

    const member = await workspaceService.updateWorkspaceMemberRole(
      workspaceId,
      memberId,
      req.user.id,
      input
    );

    res.status(200).json({
      success: true,
      data: { member },
    });
  }
);

export const updateWorkspace = asyncHandler(
  async (req: Request, res: Response) => {
    if (!req.user) {
      throw AppError.unauthorized();
    }

    const { workspaceId } = req.validated?.params as WorkspaceIdParams;
    const input = req.body as UpdateWorkspaceInput;

    const workspace = await workspaceService.updateWorkspace(
      workspaceId,
      req.user.id,
      input
    );

    res.status(200).json({
      success: true,
      data: { workspace },
    });
  }
);

export const removeMember = asyncHandler(
  async (req: Request, res: Response) => {
    if (!req.user) {
      throw AppError.unauthorized();
    }

    const { workspaceId, memberId } = req.validated
      ?.params as WorkspaceMemberParams;

    const result = await workspaceService.removeWorkspaceMember(
      workspaceId,
      memberId,
      req.user.id
    );

    res.status(200).json({
      success: true,
      data: result,
    });
  }
);

export const deleteActivity = asyncHandler(
  async (req: Request, res: Response) => {
    if (!req.user) {
      throw AppError.unauthorized();
    }

    const { workspaceId, activityId } = req.validated
      ?.params as WorkspaceActivityParams;

    const result = await workspaceService.deleteWorkspaceActivity(
      workspaceId,
      activityId
    );

    res.status(200).json({
      success: true,
      data: result,
    });
  }
);

export const clearActivities = asyncHandler(
  async (req: Request, res: Response) => {
    if (!req.user) {
      throw AppError.unauthorized();
    }

    const { workspaceId } = req.validated?.params as WorkspaceIdParams;

    const result = await workspaceService.clearWorkspaceActivities(workspaceId);

    res.status(200).json({
      success: true,
      data: result,
    });
  }
);

export const deleteWorkspace = asyncHandler(
  async (req: Request, res: Response) => {
    if (!req.user) {
      throw AppError.unauthorized();
    }

    const { workspaceId } = req.validated?.params as WorkspaceIdParams;

    const result = await workspaceService.deleteWorkspace(
      workspaceId,
      req.user.id
    );

    res.status(200).json({
      success: true,
      data: result,
    });
  }
);

