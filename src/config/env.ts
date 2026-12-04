import dotenv from "dotenv";
import { z } from "zod";

dotenv.config();

const envSchema = z.object({
  NODE_ENV: z
    .enum(["development", "test", "production"])
    .default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(5000),
  DATABASE_URL: z
    .string()
    .min(1, "DATABASE_URL is required")
    .refine(
      (value) =>
        value.startsWith("postgresql://") || value.startsWith("postgres://"),
      "DATABASE_URL must be a valid PostgreSQL connection string"
    ),
  JWT_SECRET: z
    .string()
    .min(32, "JWT_SECRET must be at least 32 characters long"),
  JWT_EXPIRES_IN: z.string().min(1).default("7d"),
  CLIENT_URL: z
    .string()
    .url("CLIENT_URL must be a valid URL (e.g., http://localhost:5173)"),
  GEMINI_API_KEY: z.string().trim().optional().default(""),
  GEMINI_MODEL: z.string().trim().min(1).default("gemini-2.5-flash"),
});

const parsedEnv = envSchema.safeParse(process.env);

if (!parsedEnv.success) {
  const formattedErrors = parsedEnv.error.issues
    .map((issue) => `  - ${issue.path.join(".") || "env"}: ${issue.message}`)
    .join("\n");

  console.error(
    `[Config] Invalid environment configuration:\n${formattedErrors}`
  );
  process.exit(1);
}

if (!parsedEnv.data.GEMINI_API_KEY && parsedEnv.data.NODE_ENV !== "test") {
  console.warn(
    "[Config] GEMINI_API_KEY is not set. AI Co-Pilot endpoints (/api/ai/*) will return 503 until configured."
  );
}

export const env = Object.freeze(parsedEnv.data);
export type Env = typeof env;

