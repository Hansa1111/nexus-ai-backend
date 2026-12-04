import { Router } from "express";
import { authenticate } from "../../middlewares";

const boardRouter = Router();

boardRouter.use(authenticate);

// TODO: Mount board and column CRUD & reordering endpoints

export { boardRouter };

