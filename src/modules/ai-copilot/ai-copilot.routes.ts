import { Router } from "express";
import { aiRateLimiter, authenticate } from "../../middlewares";

const aiCopilotRouter = Router();

aiCopilotRouter.use(authenticate, aiRateLimiter);

// TODO: Mount Gemini AI Copilot endpoints (task breakdown, sprint estimation, bottleneck insights)

export { aiCopilotRouter };

