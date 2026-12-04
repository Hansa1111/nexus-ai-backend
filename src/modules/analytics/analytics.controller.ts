import { Request, Response } from "express";
import { AppError, asyncHandler } from "../../utils";
import { WorkspaceAnalyticsParams } from "./analytics.schema";
import * as analyticsService from "./analytics.service";

export const getWorkspaceAnalytics = asyncHandler(
  async (req: Request, res: Response) => {
    if (!req.user) {
      throw AppError.unauthorized();
    }

    const { workspaceId } = req.validated?.params as WorkspaceAnalyticsParams;
    const analytics = await analyticsService.getWorkspaceAnalytics(workspaceId);

    res.status(200).json({
      success: true,
      data: analytics,
    });
  }
);

