import { Router } from "express";
import { authenticate } from "../../middlewares";

const workspaceRouter = Router();

workspaceRouter.use(authenticate);

// TODO: Mount workspace CRUD, member invitation, and role management endpoints

export { workspaceRouter };

