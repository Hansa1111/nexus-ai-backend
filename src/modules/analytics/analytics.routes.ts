import { Router } from "express";
import {
  authenticate,
  requireWorkspaceMember,
  validate,
} from "../../middlewares";
import * as analyticsController from "./analytics.controller";
import { workspaceAnalyticsParamsSchema } from "./analytics.schema";

const analyticsRouter = Router();

analyticsRouter.use(authenticate);

analyticsRouter.get(
  "/workspace/:workspaceId",
  validate({ params: workspaceAnalyticsParamsSchema }),
  requireWorkspaceMember,
  analyticsController.getWorkspaceAnalytics
);

export { analyticsRouter };
