import { Request, Response } from "express";
import { AppError, asyncHandler } from "../../utils";
import {
  BoardColumnParams,
  BoardIdParams,
  CreateColumnInput,
} from "./board.schema";
import * as boardService from "./board.service";

export const getBoardById = asyncHandler(
  async (req: Request, res: Response) => {
    if (!req.user) {
      throw AppError.unauthorized();
    }

    const { boardId } = req.validated?.params as BoardIdParams;
    const board = await boardService.getBoardById(boardId, req.user.id);

    res.status(200).json({
      success: true,
      data: { board },
    });
  }
);

export const createColumn = asyncHandler(
  async (req: Request, res: Response) => {
    if (!req.user) {
      throw AppError.unauthorized();
    }

    const { boardId } = req.validated?.params as BoardIdParams;
    const input = req.body as CreateColumnInput;

    const column = await boardService.createColumn(boardId, req.user.id, input);

    res.status(201).json({
      success: true,
      data: { column },
    });
  }
);

export const deleteColumn = asyncHandler(
  async (req: Request, res: Response) => {
    if (!req.user) {
      throw AppError.unauthorized();
    }

    const { boardId, columnId } = req.validated?.params as BoardColumnParams;
    const result = await boardService.deleteColumn(
      boardId,
      columnId,
      req.user.id
    );

    res.status(200).json({
      success: true,
      data: result,
    });
  }
);

