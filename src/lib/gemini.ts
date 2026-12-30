import "server-only";
import OpenAI from "openai";

const GEMINI_BASE_URL = (
  process.env.GEMINI_BASE_URL || "https://generativelanguage.googleapis.com"
).replace(/\/+$/, "");

// Gemini exposes an OpenAI-compatible REST API, so the OpenAI SDK is only used as a client.
export const GEMINI_CHAT_BASE_URL = `${GEMINI_BASE_URL}/v1beta/openai/`;
export const GEMINI_CHAT_MODEL = process.env.GEMINI_CHAT_MODEL || "gemini-3.5-flash-lite";
export const GEMINI_LIVE_MODEL = process.env.GEMINI_LIVE_MODEL || "gemini-4-live";

const TOKEN_START_WINDOW_MS = 60 * 1000;
// A single Live API connection lasts about 60 minutes.
const TOKEN_LIFETIME_MS = 65 * 60 * 1000;

export const getGeminiApiKey = () => {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not configured");
  }
  return apiKey;
};

export const getGeminiClient = () =>
  new OpenAI({ apiKey: getGeminiApiKey(), baseURL: GEMINI_CHAT_BASE_URL });

/**
 * Mints a single-use token so the browser never sees GEMINI_API_KEY. The session
 * setup is locked into the token, so the browser cannot change the model or the
 * agent's instructions either.
 */
export const createLiveToken = async (instructions: string): Promise<string> => {
  const now = Date.now();
  const response = await fetch(`${GEMINI_BASE_URL}/v1beta/auth_tokens`, {
    method: "POST",
    headers: {
      "x-goog-api-key": getGeminiApiKey(),
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      uses: 1,
      newSessionExpireTime: new Date(now + TOKEN_START_WINDOW_MS).toISOString(),
      expireTime: new Date(now + TOKEN_LIFETIME_MS).toISOString(),
      bidiGenerateContentSetup: {
        model: `models/${GEMINI_LIVE_MODEL}`,
        generationConfig: { responseModalities: ["AUDIO"] },
        systemInstruction: { parts: [{ text: instructions }] },
        // Without compression, audio sessions are cut off after 15 minutes. The default
        // trigger (80% of the context) is above the free tier's 65,000 tokens per minute.
        contextWindowCompression: { triggerTokens: "32000", slidingWindow: {} },
      },
    }),
    cache: "no-store",
  });

  if (!response.ok) {
    throw new Error(`Gemini token request failed with status ${response.status}`);
  }

  const data = (await response.json()) as { name?: string };
  if (!data.name) {
    throw new Error("Gemini token response did not contain a token");
  }
  return data.name;
};

export const getLiveUrl = () =>
  `${GEMINI_BASE_URL.replace(/^http/, "ws")}/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained`;
