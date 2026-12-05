import { Router } from "express";
import { authenticate, validate } from "../../middlewares";
import * as taskController from "./task.controller";
import {
  createTaskCommentSchema,
  createTaskSchema,
  logTimeSchema,
  taskIdParamsSchema,
  updateTaskSchema,
} from "./task.schema";

const taskRouter = Router();

taskRouter.use(authenticate);

taskRouter.post(
  "/",
  validate({ body: createTaskSchema }),
  taskController.createTask
);

taskRouter.patch(
  "/:taskId",
  validate({
    params: taskIdParamsSchema,
    body: updateTaskSchema,
  }),
  taskController.updateTask
);

taskRouter.delete(
  "/:taskId",
  validate({ params: taskIdParamsSchema }),
  taskController.deleteTask
);

taskRouter.post(
  "/:taskId/log-time",
  validate({
    params: taskIdParamsSchema,
    body: logTimeSchema,
  }),
  taskController.logTime
);

taskRouter.get(
  "/:taskId/comments",
  validate({ params: taskIdParamsSchema }),
  taskController.getComments
);

taskRouter.post(
  "/:taskId/comments",
  validate({
    params: taskIdParamsSchema,
    body: createTaskCommentSchema,
  }),
  taskController.createComment
);

export { taskRouter };
