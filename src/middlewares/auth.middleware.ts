import { NextFunction, Request, Response } from "express";
import { prisma } from "../config/prisma";
import { AppError, asyncHandler, verifyAccessToken } from "../utils";

export const authenticate = asyncHandler(
  async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      throw AppError.unauthorized("Missing or malformed Authorization header");
    }

    const token = authHeader.slice(7).trim();
    if (!token) {
      throw AppError.unauthorized("Missing authentication token");
    }

    const payload = verifyAccessToken(token);

    const user = await prisma.user.findUnique({
      where: { id: payload.sub },
      select: {
        id: true,
        email: true,
        name: true,
      },
    });

    if (!user) {
      throw AppError.unauthorized("User account no longer exists");
    }

    req.user = user;
    next();
  }
);

