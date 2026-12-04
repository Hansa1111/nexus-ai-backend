import { Router } from "express";
import { authRateLimiter } from "../../middlewares";

const authRouter = Router();

authRouter.use(authRateLimiter);

// TODO: Mount auth endpoints (POST /register, POST /login, GET /me)

export { authRouter };

