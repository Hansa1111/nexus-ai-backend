import rateLimit from "express-rate-limit";

const createRateLimiter = (
  windowMs: number,
  limit: number,
  message: string
) => {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    handler: (_req, res) => {
      res.status(429).json({
        success: false,
        error: {
          code: "TOO_MANY_REQUESTS",
          message,
        },
      });
    },
  });
};

export const apiRateLimiter = createRateLimiter(
  15 * 60 * 1000,
  100,
  "Too many API requests from this IP, please try again in 15 minutes"
);

export const authRateLimiter = createRateLimiter(
  15 * 60 * 1000,
  15,
  "Too many authentication attempts, please try again in 15 minutes"
);

export const aiRateLimiter = createRateLimiter(
  15 * 60 * 1000,
  20,
  "AI Copilot rate limit exceeded, please wait before sending more requests"
);

