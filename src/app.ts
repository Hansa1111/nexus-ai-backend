import cors from "cors";
import express, { Application, Request, Response } from "express";
import helmet from "helmet";
import morgan from "morgan";
import { corsOriginHandler } from "./config/cors";
import { env } from "./config/env";
import {
  apiRateLimiter,
  globalErrorHandler,
  notFoundHandler,
} from "./middlewares";
import { apiRouter } from "./modules";

export const createApp = (): Application => {
  const app = express();

  // Trust first reverse-proxy hop for accurate IP rate limiting
  app.set("trust proxy", 1);

  // Core security & HTTP middlewares
  app.use(helmet());
  app.use(
    cors({
      origin: corsOriginHandler,
      credentials: true,
      methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
      allowedHeaders: ["Content-Type", "Authorization"],
    })
  );

  // HTTP request logging & dev duration telemetry
  if (env.NODE_ENV === "development") {
    app.use((req, res, next) => {
      const start = process.hrtime.bigint();
      res.on("finish", () => {
        const durationMs = Number(process.hrtime.bigint() - start) / 1_000_000;
        console.log(
          `[API] ${req.method} ${req.originalUrl} ${res.statusCode} - ${Math.round(durationMs)}ms`
        );
      });
      next();
    });
  } else if (env.NODE_ENV !== "test") {
    app.use(morgan("combined"));
  }

  // Body parsers with payload size limits
  app.use(express.json({ limit: "1mb" }));
  app.use(express.urlencoded({ extended: true, limit: "1mb" }));

  // Unthrottled liveness health check
  app.get("/api/health", (_req: Request, res: Response) => {
    res.status(200).json({
      success: true,
      status: "ok",
      service: "nexusai-backend",
      environment: env.NODE_ENV,
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.floor(process.uptime()),
    });
  });

  // Global API rate limiting & modular API routes
  app.use("/api", apiRateLimiter, apiRouter);

  // 404 & centralized error handling
  app.use(notFoundHandler);
  app.use(globalErrorHandler);

  return app;
};

export const app = createApp();

