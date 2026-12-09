import { env } from "./env";

const DEV_LAN_ORIGIN_REGEX =
  /^http:\/\/(172\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+):3000$/;

export const getAllowedOrigins = (): string[] => {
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

export const isCorsOriginAllowed = (origin?: string): boolean => {
  if (!origin) return true;

  const normalized = origin.trim().replace(/\/+$/, "");
  if (getAllowedOrigins().includes(normalized)) {
    return true;
  }

  if (env.NODE_ENV !== "production" && DEV_LAN_ORIGIN_REGEX.test(normalized)) {
    return true;
  }

  return false;
};

export const corsOriginHandler = (
  origin: string | undefined,
  callback: (err: Error | null, allow?: boolean) => void
): void => {
  if (isCorsOriginAllowed(origin)) {
    callback(null, true);
    return;
  }
  callback(new Error(`CORS blocked for origin: ${origin}`));
};
