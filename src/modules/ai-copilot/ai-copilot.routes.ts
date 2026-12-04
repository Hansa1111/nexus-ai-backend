import { Router } from "express";
import {
  aiRateLimiter,
  authenticate,
  requireWorkspaceMember,
  validate,
} from "../../middlewares";
import * as aiCopilotController from "./ai-copilot.controller";
import {
  bulkCreateTasksSchema,
  burnoutRadarParamsSchema,
  parseNotesSchema,
} from "./ai-copilot.schema";

const aiCopilotRouter = Router();

aiCopilotRouter.use(authenticate, aiRateLimiter);

aiCopilotRouter.post(
  "/parse-notes",
  validate({ body: parseNotesSchema }),
  requireWorkspaceMember,
  aiCopilotController.parseNotes
);

aiCopilotRouter.post(
  "/bulk-create-tasks",
  validate({ body: bulkCreateTasksSchema }),
  requireWorkspaceMember,
  aiCopilotController.bulkCreateTasks
);

aiCopilotRouter.get(
  "/burnout-radar/:workspaceId",
  validate({ params: burnoutRadarParamsSchema }),
  requireWorkspaceMember,
  aiCopilotController.getBurnoutRadar
);

export { aiCopilotRouter };
