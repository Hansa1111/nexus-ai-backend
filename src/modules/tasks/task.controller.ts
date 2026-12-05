import { Request, Response } from "express";
import { AppError, asyncHandler } from "../../utils";
import {
  CreateTaskCommentInput,
  CreateTaskInput,
  LogTimeInput,
  TaskIdParams,
  UpdateTaskInput,
} from "./task.schema";
import * as taskService from "./task.service";

export const createTask = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) {
    throw AppError.unauthorized();
  }

  const input = req.body as CreateTaskInput;
  const task = await taskService.createTask(req.user.id, input);

  res.status(201).json({
    success: true,
    data: { task },
  });
});

export const updateTask = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) {
    throw AppError.unauthorized();
  }

  const { taskId } = req.validated?.params as TaskIdParams;
  const input = req.body as UpdateTaskInput;
  const task = await taskService.updateTask(taskId, req.user.id, input);

  res.status(200).json({
    success: true,
    data: { task },
  });
});

export const deleteTask = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) {
    throw AppError.unauthorized();
  }

  const { taskId } = req.validated?.params as TaskIdParams;
  const result = await taskService.deleteTask(taskId, req.user.id);

  res.status(200).json({
    success: true,
    data: result,
  });
});

export const logTime = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) {
    throw AppError.unauthorized();
  }

  const { taskId } = req.validated?.params as TaskIdParams;
  const input = req.body as LogTimeInput;
  const task = await taskService.logTaskTime(taskId, req.user.id, input);

  res.status(200).json({
    success: true,
    data: { task },
  });
});

export const getComments = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) {
    throw AppError.unauthorized();
  }

  const { taskId } = req.validated?.params as TaskIdParams;
  const comments = await taskService.getTaskComments(taskId, req.user.id);

  res.status(200).json({
    success: true,
    data: { comments },
  });
});

export const createComment = asyncHandler(
  async (req: Request, res: Response) => {
    if (!req.user) {
      throw AppError.unauthorized();
    }

    const { taskId } = req.validated?.params as TaskIdParams;
    const input = req.body as CreateTaskCommentInput;
    const comment = await taskService.createTaskComment(
      taskId,
      req.user.id,
      input
    );

    res.status(201).json({
      success: true,
      data: { comment },
    });
  }
);

