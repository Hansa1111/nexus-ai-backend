import { GoogleGenAI, Schema } from "@google/genai";
import { z } from "zod";
import { AppError } from "../utils";
import { env } from "./env";

export const GEMINI_MODEL = env.GEMINI_MODEL || "gemini-3.8-flash";
export const GEMINI_FALLBACK_MODEL = "gemini-2.5-flash";
export const GEMINI_FALLBACK_MODELS = [
  "gemini-2.5-flash",
  "gemini-3.8-pro",
] as const;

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
  operation?: string;
  systemInstruction: string;
  prompt: string;
  responseSchema: Schema;
  schema: z.ZodType<T>;
  temperature?: number;
  timeoutMs?: number;
}

interface ExtractedGeminiError {
  status?: number;
  apiStatus?: string;
  message: string;
}

const scrubSecrets = (text: string): string => {
  if (!env.GEMINI_API_KEY) return text;
  return text.split(env.GEMINI_API_KEY).join("[REDACTED_API_KEY]");
};

const extractGeminiError = (error: unknown): ExtractedGeminiError => {
  let status: number | undefined;
  let apiStatus: string | undefined;
  let message = "Unknown Gemini API error";

  if (typeof error === "object" && error !== null) {
    const errObj = error as Record<string, unknown>;
    if (typeof errObj.status === "number") {
      status = errObj.status;
    } else if (typeof errObj.statusCode === "number") {
      status = errObj.statusCode;
    }
    if (typeof errObj.code === "string") {
      apiStatus = errObj.code;
    }
  }

  if (error instanceof Error && error.message) {
    message = error.message;

    // @google/genai ApiError frequently embeds a JSON payload in error.message
    const jsonStart = error.message.indexOf("{");
    if (jsonStart !== -1) {
      try {
        const parsed = JSON.parse(error.message.slice(jsonStart)) as {
          error?: { code?: number; message?: string; status?: string };
        };
        if (parsed?.error) {
          if (typeof parsed.error.code === "number" && !status) {
            status = parsed.error.code;
          }
          if (typeof parsed.error.status === "string") {
            apiStatus = parsed.error.status;
          }
          if (typeof parsed.error.message === "string") {
            message = parsed.error.message;
          }
        }
      } catch {
        // Keep raw error.message if not valid JSON
      }
    }
  } else if (typeof error === "string") {
    message = error;
  }

  return {
    status,
    apiStatus,
    message: scrubSecrets(message),
  };
};

const shouldFallbackToSecondaryModel = (
  info: ExtractedGeminiError
): boolean => {
  const lower = info.message.toLowerCase();

  // Never fallback on invalid API key / authentication failures
  if (
    info.status === 401 ||
    info.status === 403 ||
    lower.includes("api key not valid") ||
    lower.includes("api_key_invalid") ||
    lower.includes("permission_denied") ||
    lower.includes("unauthenticated")
  ) {
    return false;
  }

  // Fallback when primary model is unavailable, unsupported, overloaded, or rate-limited
  return (
    info.status === 404 ||
    info.status === 429 ||
    info.status === 500 ||
    info.status === 502 ||
    info.status === 503 ||
    info.status === 504 ||
    lower.includes("not found") ||
    lower.includes("not supported") ||
    lower.includes("unavailable") ||
    lower.includes("overloaded") ||
    lower.includes("model")
  );
};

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
  operation = "generateStructuredJson",
  systemInstruction,
  prompt,
  responseSchema,
  schema,
  temperature = 0.2,
  timeoutMs = 30_000,
}: GenerateStructuredJsonOptions<T>): Promise<T> => {
  const client = getGeminiClient();
  const isDev = env.NODE_ENV !== "production";

  const candidateModels = Array.from(
    new Set([GEMINI_MODEL, ...GEMINI_FALLBACK_MODELS])
  );

  let rawText: string | undefined;
  let usedModel = candidateModels[0];
  let lastError: unknown;
  let lastErrorInfo: ExtractedGeminiError | null = null;
  let timedOut = false;

  for (let i = 0; i < candidateModels.length; i += 1) {
    const model = candidateModels[i];
    const hasFallback = i < candidateModels.length - 1;
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await client.models.generateContent({
        model,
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
      usedModel = model;
      lastError = undefined;
      lastErrorInfo = null;
      timedOut = false;
      break;
    } catch (error) {
      if (error instanceof AppError) {
        throw error;
      }

      const info = extractGeminiError(error);
      lastError = error;
      lastErrorInfo = info;
      timedOut = controller.signal.aborted;

      console.error(
        `[Gemini] API error during "${operation}" with model "${model}":`,
        {
          status: info.status,
          apiStatus: info.apiStatus,
          message: info.message,
          timedOut,
        }
      );
      console.error(`[Gemini] Raw error object (${model}):`, error);

      if (hasFallback && !timedOut && shouldFallbackToSecondaryModel(info)) {
        const nextModel = candidateModels[i + 1];
        console.warn(
          `[Gemini] Falling back from "${model}" to "${nextModel}" for "${operation}"...`
        );
        continue;
      }

      break;
    } finally {
      clearTimeout(timeoutId);
    }
  }

  if (lastError !== undefined) {
    const info = lastErrorInfo ?? extractGeminiError(lastError);
    const devDetails = isDev
      ? {
          operation,
          attemptedModels: candidateModels,
          status: info.status,
          apiStatus: info.apiStatus,
          underlyingError: info.message,
        }
      : undefined;

    if (timedOut) {
      throw new AppError(
        isDev
          ? `Gemini AI request timed out (${usedModel}): ${info.message}`
          : "Gemini AI request timed out. Please try again.",
        504,
        "AI_TIMEOUT",
        devDetails
      );
    }

    const lower = info.message.toLowerCase();
    const isAuthFailure =
      info.status === 401 ||
      info.status === 403 ||
      lower.includes("api key not valid") ||
      lower.includes("api_key_invalid");

    if (isAuthFailure) {
      throw new AppError(
        isDev
          ? `Gemini AI authentication failed: ${info.message}`
          : "Gemini AI authentication failed. Please verify your GEMINI_API_KEY.",
        503,
        "AI_AUTH_ERROR",
        devDetails
      );
    }

    if (info.status === 429) {
      throw new AppError(
        isDev
          ? `Gemini AI quota exceeded: ${info.message}`
          : "Gemini AI quota exceeded. Please wait a moment and try again.",
        429,
        "AI_QUOTA_EXCEEDED",
        devDetails
      );
    }

    throw new AppError(
      isDev
        ? `Gemini AI error (${usedModel}): ${info.message}`
        : "AI service is temporarily unavailable. Please try again later.",
      502,
      "AI_UPSTREAM_ERROR",
      devDetails
    );
  }

  if (!rawText || rawText.trim().length === 0) {
    console.error(
      `[Gemini] Empty response during "${operation}" with model "${usedModel}"`
    );
    throw new AppError(
      isDev
        ? `Gemini AI (${usedModel}) returned an empty response for "${operation}".`
        : "Gemini AI returned an empty response. Please try again.",
      502,
      "AI_EMPTY_RESPONSE"
    );
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(stripMarkdownFences(rawText));
  } catch (parseError) {
    console.error(
      `[Gemini] Malformed JSON during "${operation}" (${usedModel}):`,
      { parseError, rawPreview: rawText.slice(0, 500) }
    );
    throw new AppError(
      isDev
        ? `Gemini AI (${usedModel}) returned malformed JSON: ${
            parseError instanceof Error ? parseError.message : "Parse error"
          }`
        : "Gemini AI returned malformed JSON output. Please retry.",
      502,
      "AI_INVALID_JSON"
    );
  }

  const validated = schema.safeParse(parsedJson);
  if (!validated.success) {
    const issues = validated.error.issues.map((issue) => ({
      path: issue.path.join("."),
      message: issue.message,
    }));
    console.error(
      `[Gemini] Schema mismatch during "${operation}" (${usedModel}):`,
      issues
    );
    throw new AppError(
      isDev
        ? `Gemini AI (${usedModel}) output failed schema validation for "${operation}".`
        : "Gemini AI output did not match the expected structure.",
      502,
      "AI_SCHEMA_MISMATCH",
      issues
    );
  }

  return validated.data;
};
