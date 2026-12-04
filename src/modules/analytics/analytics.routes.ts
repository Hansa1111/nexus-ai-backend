import { Router } from "express";
import { authenticate } from "../../middlewares";

const analyticsRouter = Router();

analyticsRouter.use(authenticate);

// TODO: Mount workspace analytics, velocity, workload, and activity log endpoints

export { analyticsRouter };

