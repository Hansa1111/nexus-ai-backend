import cors from "cors";
import express, { Application, Request, Response } from "express";
import helmet from "helmet";
import morgan from "morgan";
import { env } from "./config/env";
import {
  apiRateLimiter,
  globalErrorHandler,
  notFoundHandler,
} from "./middlewares";
import { apiRouter } from "./modules";

const getAllowedOrigins = (): string[] => {
  const configured = env.CLIENT_URL.split(",")
    .map((origin) => origin.trim().replace(/\/+$/, ""))
    .filter(Boolean);

  return Array.from(
    new Set([
      "http://localhost:3000",
      "http://127.0.0.1:3000",
      ...configured,
    ])
  );
};

export const createApp = (): Application => {
  const app = express();
  const allowedOrigins = getAllowedOrigins();

  // Trust first reverse-proxy hop for accurate IP rate limiting
  app.set("trust proxy", 1);

  // Core security & HTTP middlewares
  app.use(helmet());
  app.use(
    cors({
      origin: (origin, callback) => {
        // Allow non-browser clients (curl/health probes) and allowlisted origins
        if (!origin || allowedOrigins.includes(origin.replace(/\/+$/, ""))) {
          callback(null, true);
          return;
        }
        callback(new Error(`CORS blocked for origin: ${origin}`));
      },
      credentials: true,
      methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
      allowedHeaders: ["Content-Type", "Authorization"],
    })
  );

  // HTTP request logging
  if (env.NODE_ENV !== "test") {
    app.use(morgan(env.NODE_ENV === "production" ? "combined" : "dev"));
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

