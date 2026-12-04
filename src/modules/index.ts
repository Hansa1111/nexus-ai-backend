import { Router } from "express";
import { aiCopilotRouter } from "./ai-copilot/ai-copilot.routes";
import { analyticsRouter } from "./analytics/analytics.routes";
import { authRouter } from "./auth/auth.routes";
import { boardRouter } from "./boards/board.routes";
import { taskRouter } from "./tasks/task.routes";
import { workspaceRouter } from "./workspaces/workspace.routes";

const apiRouter = Router();

apiRouter.use("/auth", authRouter);
apiRouter.use("/workspaces", workspaceRouter);
apiRouter.use("/boards", boardRouter);
apiRouter.use("/tasks", taskRouter);
apiRouter.use("/ai-copilot", aiCopilotRouter);
apiRouter.use("/analytics", analyticsRouter);

export { apiRouter };

