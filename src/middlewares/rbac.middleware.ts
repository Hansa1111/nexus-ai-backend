import { WorkspaceRole } from "@prisma/client";
import { NextFunction, Request, Response } from "express";
import { prisma } from "../config/prisma";
import { AppError, asyncHandler } from "../utils";

const extractWorkspaceId = (req: Request): string | undefined => {
  const paramId = req.params.workspaceId;
  if (typeof paramId === "string" && paramId.trim().length > 0) {
    return paramId.trim();
  }

  const body = req.body as Record<string, unknown> | undefined;
  if (typeof body?.workspaceId === "string" && body.workspaceId.trim().length > 0) {
    return body.workspaceId.trim();
  }

  const queryId = req.query.workspaceId;
  if (typeof queryId === "string" && queryId.trim().length > 0) {
    return queryId.trim();
  }

  return undefined;
};

export const requireWorkspaceRole = (...allowedRoles: WorkspaceRole[]) => {
  return asyncHandler(
    async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
      if (!req.user) {
        throw AppError.unauthorized("Authentication required before RBAC check");
      }

      const workspaceId = extractWorkspaceId(req);
      if (!workspaceId) {
        throw AppError.badRequest("Workspace ID is required");
      }

      const membership = await prisma.workspaceMember.findUnique({
        where: {
          userId_workspaceId: {
            userId: req.user.id,
            workspaceId,
          },
        },
        select: {
          role: true,
        },
      });

      if (!membership) {
        throw AppError.forbidden("You are not a member of this workspace");
      }

      if (
        allowedRoles.length > 0 &&
        !allowedRoles.includes(membership.role)
      ) {
        throw AppError.forbidden(
          `Insufficient permissions. Required role: ${allowedRoles.join(" or ")}`
        );
      }

      req.workspaceId = workspaceId;
      req.workspaceRole = membership.role;
      next();
    }
  );
};

export const requireWorkspaceMember = requireWorkspaceRole(
  WorkspaceRole.ADMIN,
  WorkspaceRole.MANAGER,
  WorkspaceRole.MEMBER
);

