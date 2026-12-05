import { Router } from "express";
import { authenticate, validate } from "../../middlewares";
import * as boardController from "./board.controller";
import {
  boardColumnParamsSchema,
  boardIdParamsSchema,
  createColumnSchema,
} from "./board.schema";

const boardRouter = Router();

boardRouter.use(authenticate);

boardRouter.get(
  "/:boardId",
  validate({ params: boardIdParamsSchema }),
  boardController.getBoardById
);

boardRouter.post(
  "/:boardId/columns",
  validate({
    params: boardIdParamsSchema,
    body: createColumnSchema,
  }),
  boardController.createColumn
);

boardRouter.delete(
  "/:boardId/columns/:columnId",
  validate({ params: boardColumnParamsSchema }),
  boardController.deleteColumn
);

export { boardRouter };
