import { Request, Response } from "express";
import { AppError, asyncHandler } from "../../utils";
import {
  CreateTaskInput,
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

