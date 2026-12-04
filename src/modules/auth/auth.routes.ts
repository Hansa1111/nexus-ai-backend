import { Router } from "express";
import { authenticate, authRateLimiter, validate } from "../../middlewares";
import * as authController from "./auth.controller";
import { loginSchema, registerSchema } from "./auth.schema";

const authRouter = Router();

authRouter.post(
  "/register",
  authRateLimiter,
  validate({ body: registerSchema }),
  authController.register
);

authRouter.post(
  "/login",
  authRateLimiter,
  validate({ body: loginSchema }),
  authController.login
);

authRouter.get("/me", authenticate, authController.getMe);

export { authRouter };
