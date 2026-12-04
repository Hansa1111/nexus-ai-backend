import jwt, { SignOptions } from "jsonwebtoken";
import { env } from "../config/env";
import { AppError } from "./AppError";

export interface JwtTokenPayload {
  sub: string;
  email: string;
  name: string;
}

export const signAccessToken = (
  payload: JwtTokenPayload,
  expiresIn: SignOptions["expiresIn"] = env.JWT_EXPIRES_IN as SignOptions["expiresIn"]
): string => {
  return jwt.sign(payload, env.JWT_SECRET, {
    expiresIn,
    issuer: "nexusai-backend",
  });
};

export const verifyAccessToken = (token: string): JwtTokenPayload => {
  try {
    const decoded = jwt.verify(token, env.JWT_SECRET, {
      issuer: "nexusai-backend",
    });

    if (
      typeof decoded !== "object" ||
      decoded === null ||
      typeof decoded.sub !== "string" ||
      typeof (decoded as Record<string, unknown>).email !== "string" ||
      typeof (decoded as Record<string, unknown>).name !== "string"
    ) {
      throw AppError.unauthorized("Invalid authentication token payload");
    }

    return {
      sub: decoded.sub,
      email: (decoded as Record<string, string>).email,
      name: (decoded as Record<string, string>).name,
    };
  } catch (error) {
    if (error instanceof AppError) {
      throw error;
    }

    if (error instanceof jwt.TokenExpiredError) {
      throw AppError.unauthorized("Authentication token has expired");
    }

    throw AppError.unauthorized("Invalid authentication token");
  }
};

