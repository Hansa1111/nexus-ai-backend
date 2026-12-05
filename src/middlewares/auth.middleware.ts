import { NextFunction, Request, Response } from "express";
import { prisma } from "../config/prisma";
import { AuthenticatedUser } from "../types/express";
import { AppError, asyncHandler, verifyAccessToken } from "../utils";

const USER_CACHE_TTL_MS = 60_000;

interface CachedUserEntry {
  user: AuthenticatedUser;
  expiresAt: number;
}

const verifiedUserCache = new Map<string, CachedUserEntry>();

const getCachedUser = (userId: string): AuthenticatedUser | null => {
  const entry = verifiedUserCache.get(userId);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    verifiedUserCache.delete(userId);
    return null;
  }
  return entry.user;
};

const setCachedUser = (user: AuthenticatedUser): void => {
  // Prevent unbounded growth in long-running processes
  if (verifiedUserCache.size > 1000) {
    const oldestKey = verifiedUserCache.keys().next().value;
    if (oldestKey) verifiedUserCache.delete(oldestKey);
  }
  verifiedUserCache.set(user.id, {
    user,
    expiresAt: Date.now() + USER_CACHE_TTL_MS,
  });
};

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

    const cachedUser = getCachedUser(payload.sub);
    if (cachedUser) {
      req.user = cachedUser;
      next();
      return;
    }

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

    setCachedUser(user);
    req.user = user;
    next();
  }
);
