import "server-only";
import OpenAI from "openai";

// xAI exposes an OpenAI-compatible REST API, so the OpenAI SDK is only used as a client.
export const XAI_BASE_URL = (process.env.XAI_BASE_URL || "https://api.x.ai/v1").replace(/\/+$/, "");
export const XAI_CHAT_MODEL = process.env.XAI_CHAT_MODEL || "grok-4.20-0309-non-reasoning";
export const XAI_REALTIME_MODEL = process.env.XAI_REALTIME_MODEL || "grok-voice-latest";

const REALTIME_SECRET_TTL_SECONDS = 60;

export const getXaiApiKey = () => {
  const apiKey = process.env.XAI_API_KEY;
  if (!apiKey) {
    throw new Error("XAI_API_KEY is not configured");
  }
  return apiKey;
};

export const getXaiClient = () =>
  new OpenAI({ apiKey: getXaiApiKey(), baseURL: XAI_BASE_URL });

/** Mints a short-lived token so the browser never sees XAI_API_KEY. */
export const createRealtimeClientSecret = async (): Promise<string> => {
  const response = await fetch(`${XAI_BASE_URL}/realtime/client_secrets`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${getXaiApiKey()}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ expires_after: { seconds: REALTIME_SECRET_TTL_SECONDS } }),
    cache: "no-store",
  });

  if (!response.ok) {
    throw new Error(`xAI client secret request failed with status ${response.status}`);
  }

  const data = (await response.json()) as { value?: string };
  if (!data.value) {
    throw new Error("xAI client secret response did not contain a value");
  }
  return data.value;
};

export const getRealtimeUrl = () =>
  `${XAI_BASE_URL.replace(/^http/, "ws")}/realtime?model=${encodeURIComponent(XAI_REALTIME_MODEL)}`;
