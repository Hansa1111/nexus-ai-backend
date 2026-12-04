import { Router } from "express";
import { authenticate, validate } from "../../middlewares";
import * as taskController from "./task.controller";
import {
  createTaskSchema,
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

export { taskRouter };
