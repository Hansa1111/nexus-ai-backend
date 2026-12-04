import { Router } from "express";
import { authenticate } from "../../middlewares";

const taskRouter = Router();

taskRouter.use(authenticate);

// TODO: Mount task CRUD, column movement, ordering, and dependency endpoints

export { taskRouter };

