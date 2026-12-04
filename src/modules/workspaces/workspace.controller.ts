import { Request, Response } from "express";
import { AppError, asyncHandler } from "../../utils";
import {
  AddWorkspaceMemberInput,
  CreateWorkspaceInput,
  WorkspaceIdParams,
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

