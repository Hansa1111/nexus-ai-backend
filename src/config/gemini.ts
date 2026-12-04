import { GoogleGenAI, Schema } from "@google/genai";
import { z } from "zod";
import { AppError } from "../utils";
import { env } from "./env";

export const GEMINI_MODEL = env.GEMINI_MODEL || "gemini-2.5-flash";

const PLACEHOLDER_KEYS = new Set([
  "",
  "your-gemini-api-key",
  "your_gemini_api_key",
  "changeme",
]);

const isApiKeyConfigured = (apiKey: string): boolean => {
  const trimmed = apiKey.trim();
  return trimmed.length > 0 && !PLACEHOLDER_KEYS.has(trimmed.toLowerCase());
};

let cachedClient: GoogleGenAI | null = isApiKeyConfigured(env.GEMINI_API_KEY)
  ? new GoogleGenAI({ apiKey: env.GEMINI_API_KEY })
  : null;

export const geminiClient = cachedClient;

export const getGeminiClient = (): GoogleGenAI => {
  if (!isApiKeyConfigured(env.GEMINI_API_KEY)) {
    throw new AppError(
      "Gemini AI is not configured. Please set a valid GEMINI_API_KEY in backend/.env.",
      503,
      "AI_NOT_CONFIGURED"
    );
  }

  if (!cachedClient) {
    cachedClient = new GoogleGenAI({ apiKey: env.GEMINI_API_KEY });
  }

  return cachedClient;
};

export interface GenerateStructuredJsonOptions<T> {
  systemInstruction: string;
  prompt: string;
  responseSchema: Schema;
  schema: z.ZodType<T>;
  temperature?: number;
  timeoutMs?: number;
}

const stripMarkdownFences = (raw: string): string => {
  const trimmed = raw.trim();
  if (trimmed.startsWith("```")) {
    return trimmed
      .replace(/^```(?:json)?\s*/i, "")
      .replace(/\s*```$/, "")
      .trim();
  }
  return trimmed;
};

export const generateStructuredJson = async <T>({
  systemInstruction,
  prompt,
  responseSchema,
  schema,
  temperature = 0.2,
  timeoutMs = 30_000,
}: GenerateStructuredJsonOptions<T>): Promise<T> => {
  const client = getGeminiClient();

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  let rawText: string | undefined;
  try {
    const response = await client.models.generateContent({
      model: GEMINI_MODEL,
      contents: prompt,
      config: {
        systemInstruction,
        responseMimeType: "application/json",
        responseSchema,
        temperature,
        abortSignal: controller.signal,
      },
    });

    rawText = response.text;
  } catch (error) {
    if (error instanceof AppError) {
      throw error;
    }

    if (controller.signal.aborted) {
      throw new AppError(
        "Gemini AI request timed out. Please try again.",
        504,
        "AI_TIMEOUT"
      );
    }

    const status =
      typeof error === "object" && error !== null && "status" in error
        ? Number((error as { status?: unknown }).status)
        : undefined;

    if (status === 401 || status === 403) {
      throw new AppError(
        "Gemini AI authentication failed. Please verify your GEMINI_API_KEY.",
        503,
        "AI_AUTH_ERROR"
      );
    }

    if (status === 429) {
      throw new AppError(
        "Gemini AI quota exceeded. Please wait a moment and try again.",
        429,
        "AI_QUOTA_EXCEEDED"
      );
    }

    console.error("[Gemini] Upstream API error:", error);
    throw new AppError(
      "AI service is temporarily unavailable. Please try again later.",
      502,
      "AI_UPSTREAM_ERROR"
    );
  } finally {
    clearTimeout(timeoutId);
  }

  if (!rawText || rawText.trim().length === 0) {
    throw new AppError(
      "Gemini AI returned an empty response. Please try again.",
      502,
      "AI_EMPTY_RESPONSE"
    );
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(stripMarkdownFences(rawText));
  } catch {
    throw new AppError(
      "Gemini AI returned malformed JSON output. Please retry.",
      502,
      "AI_INVALID_JSON"
    );
  }

  const validated = schema.safeParse(parsedJson);
  if (!validated.success) {
    throw new AppError(
      "Gemini AI output did not match the expected structure.",
      502,
      "AI_SCHEMA_MISMATCH",
      validated.error.issues.map((issue) => ({
        path: issue.path.join("."),
        message: issue.message,
      }))
    );
  }

  return validated.data;
};
