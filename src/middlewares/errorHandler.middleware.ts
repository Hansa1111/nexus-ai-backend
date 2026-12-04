import { Prisma } from "@prisma/client";
import { NextFunction, Request, Response } from "express";
import { ZodError } from "zod";
import { env } from "../config/env";
import { AppError } from "../utils";

interface ErrorResponseBody {
  success: false;
  error: {
    code: string;
    message: string;
    details?: unknown;
    stack?: string;
  };
}

export const notFoundHandler = (
  req: Request,
  _res: Response,
  next: NextFunction
): void => {
  next(AppError.notFound(`Route ${req.method} ${req.originalUrl} not found`));
};

export const globalErrorHandler = (
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction
): void => {
  let statusCode = 500;
  let code = "INTERNAL_SERVER_ERROR";
  let message = "An unexpected error occurred";
  let details: unknown;

  if (err instanceof AppError) {
    statusCode = err.statusCode;
    code = err.code;
    message = err.message;
    details = err.details;
  } else if (err instanceof ZodError) {
    statusCode = 400;
    code = "VALIDATION_ERROR";
    message = "Request validation failed";
    details = err.issues.map((issue) => ({
      path: issue.path.join("."),
      message: issue.message,
    }));
  } else if (err instanceof Prisma.PrismaClientKnownRequestError) {
    switch (err.code) {
      case "P2002":
        statusCode = 409;
        code = "UNIQUE_CONSTRAINT_VIOLATION";
        message = "A record with this unique value already exists";
        details = err.meta?.target;
        break;
      case "P2025":
        statusCode = 404;
        code = "RECORD_NOT_FOUND";
        message = "The requested record was not found";
        break;
      case "P2003":
        statusCode = 400;
        code = "FOREIGN_KEY_VIOLATION";
        message = "Referenced record does not exist";
        break;
      default:
        statusCode = 400;
        code = `DATABASE_ERROR_${err.code}`;
        message = "Database request failed";
    }
  } else if (err instanceof Prisma.PrismaClientValidationError) {
    statusCode = 400;
    code = "DATABASE_VALIDATION_ERROR";
    message = "Invalid database query parameters";
  } else if (
    err instanceof SyntaxError &&
    "status" in err &&
    (err as { status?: number }).status === 400
  ) {
    statusCode = 400;
    code = "INVALID_JSON";
    message = "Malformed JSON payload in request body";
  } else if (err instanceof Error) {
    if (env.NODE_ENV !== "production") {
      message = err.message;
    }
  }

  if (statusCode >= 500) {
    console.error("[Error]", err);
  }

  const response: ErrorResponseBody = {
    success: false,
    error: {
      code,
      message,
      ...(details !== undefined ? { details } : {}),
      ...(env.NODE_ENV === "development" && err instanceof Error
        ? { stack: err.stack }
        : {}),
    },
  };

  res.status(statusCode).json(response);
};

