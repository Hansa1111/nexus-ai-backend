import { Request, Response } from "express";
import { AppError, asyncHandler } from "../../utils";
import {
  BulkCreateTasksInput,
  BurnoutRadarParams,
  ParseNotesInput,
} from "./ai-copilot.schema";
import * as aiCopilotService from "./ai-copilot.service";

export const parseNotes = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) {
    throw AppError.unauthorized();
  }

  const input = req.body as ParseNotesInput;
  const result = await aiCopilotService.parseMeetingNotes(input);

  res.status(200).json({
    success: true,
    data: result,
  });
});

export const bulkCreateTasks = asyncHandler(
  async (req: Request, res: Response) => {
    if (!req.user) {
      throw AppError.unauthorized();
    }

    const input = req.body as BulkCreateTasksInput;
    const result = await aiCopilotService.bulkCreateTasks(req.user.id, input);

    res.status(201).json({
      success: true,
      data: result,
    });
  }
);

export const getBurnoutRadar = asyncHandler(
  async (req: Request, res: Response) => {
    if (!req.user) {
      throw AppError.unauthorized();
    }

    const { workspaceId } = req.validated?.params as BurnoutRadarParams;
    const report = await aiCopilotService.getBurnoutRadar(workspaceId);

    res.status(200).json({
      success: true,
      data: report,
    });
  }
);

