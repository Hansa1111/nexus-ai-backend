import { NextFunction, Request, RequestHandler, Response } from "express";
import { z } from "zod";
import { AppError } from "../utils";

export interface RequestValidationSchema {
  body?: z.ZodType;
  params?: z.ZodType;
  query?: z.ZodType;
}

export const validate = (schema: RequestValidationSchema): RequestHandler => {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const errors: Array<{ location: string; path: string; message: string }> = [];
    const validated: NonNullable<Request["validated"]> = {};

    if (schema.body) {
      const result = schema.body.safeParse(req.body);
      if (!result.success) {
        for (const issue of result.error.issues) {
          errors.push({
            location: "body",
            path: issue.path.join("."),
            message: issue.message,
          });
        }
      } else {
        req.body = result.data;
        validated.body = result.data;
      }
    }

    if (schema.params) {
      const result = schema.params.safeParse(req.params);
      if (!result.success) {
        for (const issue of result.error.issues) {
          errors.push({
            location: "params",
            path: issue.path.join("."),
            message: issue.message,
          });
        }
      } else {
        validated.params = result.data;
      }
    }

    if (schema.query) {
      const result = schema.query.safeParse(req.query);
      if (!result.success) {
        for (const issue of result.error.issues) {
          errors.push({
            location: "query",
            path: issue.path.join("."),
            message: issue.message,
          });
        }
      } else {
        // In Express 5, req.query is a read-only getter; expose parsed query on req.validated.
        validated.query = result.data;
      }
    }

    if (errors.length > 0) {
      return next(AppError.badRequest("Request validation failed", errors));
    }

    req.validated = validated;
    next();
  };
};

