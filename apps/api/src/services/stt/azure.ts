import { audioContainerOf, type LanguageCode } from "@plainsight/shared";
import { AiClientError } from "../aiClient.js";
import type { TranscriptionProvider } from "./types.js";

// Azure LLM Speech: the fast transcription API with `enhancedMode` on.
// Written from Microsoft's documentation as read on 4 Dec 2026
// (learn.microsoft.com/azure/ai-services/speech-service/llm-speech). First
// live run: 22 Dec 2026, 300 public clips (eval/stt-bench/README.md). The tests
// mock the HTTP call.
//
// Off by default. It runs only when AZURE_SPEECH_KEY and AZURE_SPEECH_ENDPOINT
// are both set and STT_PROVIDER (or a language override) names it. When it
// runs, the recording leaves this server for Microsoft: LLM Speech has no
// African region, so the nearest ones are in Europe (S6.6, Tofa's say of
// 4 Dec 2026, docs/ARCHITECTURE.md section 9).
//
// Limits the documentation states:
// - Hausa, Yorùbá, Igbo and Nigerian English are listed. Nigerian Pidgin is
//   not, so Pidgin never goes to Azure.
// - The response carries no usable confidence score (always 0).
// - WebM is a listed format. The MP4 container is not named; a refused
//   recording fails here and the worker falls back to the default provider.

export const AZURE_PROVIDER = "azure";
export const AZURE_API_VERSION = "2025-10-15";
const MODEL_ID = "azure/llm-speech";

const LOCALES: Partial<Record<LanguageCode, string>> = {
  ha: "ha-NG",
  yo: "yo-NG",
  ig: "ig-NG",
  en: "en-NG",
};

export interface AzureSpeechSettings {
  key: string | null;
  endpoint: string | null;
  timeoutMs: number;
}

const DEFAULT_TIMEOUT_MS = 60_000;

export function azureSettingsFromEnv(
  env: Record<string, string | undefined>,
): AzureSpeechSettings {
  const timeout = Number(env.AZURE_SPEECH_TIMEOUT_MS);
  return {
    key: env.AZURE_SPEECH_KEY?.trim() || null,
    endpoint: env.AZURE_SPEECH_ENDPOINT?.trim() || null,
    timeoutMs:
      Number.isFinite(timeout) && timeout >= 1000
        ? Math.round(timeout)
        : DEFAULT_TIMEOUT_MS,
  };
}

/** The call's address, or null when the endpoint is no https URL. */
function transcribeUrl(endpoint: string | null): string | null {
  if (!endpoint) return null;
  try {
    const base = new URL(endpoint);
    if (base.protocol !== "https:") return null;
    const url = new URL("/speechtotext/transcriptions:transcribe", base);
    url.searchParams.set("api-version", AZURE_API_VERSION);
    return url.toString();
  } catch {
    return null;
  }
}

/** `yo-ng`, `en-US` and the like, to one of our codes. Pidgin has no locale. */
function languageOfLocale(locale: string): LanguageCode | null {
  const prefix = locale.trim().toLowerCase().split(/[-_]/)[0];
  return prefix === "ha" ||
    prefix === "yo" ||
    prefix === "ig" ||
    prefix === "en"
    ? prefix
    : null;
}

interface Heard {
  text: string;
  /** The locale that covers the most speech, or null when none was named. */
  locale: string | null;
}

/** Reads the parts of the response this provider uses. Null when the shape is wrong. */
function readResponse(body: unknown): Heard | null {
  if (!body || typeof body !== "object") return null;
  const { combinedPhrases, phrases } = body as {
    combinedPhrases?: unknown;
    phrases?: unknown;
  };
  if (!Array.isArray(combinedPhrases)) return null;
  const parts: string[] = [];
  for (const phrase of combinedPhrases) {
    const text = (phrase as { text?: unknown } | null)?.text;
    if (typeof text !== "string") return null;
    if (text.trim()) parts.push(text.trim());
  }
  const spoken = new Map<string, number>();
  if (Array.isArray(phrases)) {
    for (const phrase of phrases) {
      const { locale, durationMilliseconds } = (phrase ?? {}) as {
        locale?: unknown;
        durationMilliseconds?: unknown;
      };
      if (typeof locale !== "string" || !locale) continue;
      const weight =
        typeof durationMilliseconds === "number" && durationMilliseconds > 0
          ? durationMilliseconds
          : 1;
      const key = locale.toLowerCase();
      spoken.set(key, (spoken.get(key) ?? 0) + weight);
    }
  }
  let locale: string | null = null;
  let most = 0;
  for (const [name, weight] of spoken) {
    if (weight > most) {
      most = weight;
      locale = name;
    }
  }
  return { text: parts.join(" "), locale };
}

export function createAzureProvider(
  settings: AzureSpeechSettings,
  /** Tests pass their own. The app uses the global fetch. */
  fetchFn: typeof fetch = fetch,
): TranscriptionProvider {
  const url = transcribeUrl(settings.endpoint);
  const key = settings.key;
  return {
    name: AZURE_PROVIDER,
    configured: () => key !== null && url !== null,
    // No hint: the service detects the language. Pidgin: never.
    supports: (language) => language === null || language in LOCALES,
    async transcribe(input) {
      if (!key || !url) throw new AiClientError("azure_not_configured", false);
      const hinted = input.languageHint
        ? LOCALES[input.languageHint]
        : undefined;
      if (input.languageHint && !hinted)
        throw new AiClientError("azure_unsupported_language", false);

      const container = audioContainerOf(input.audio.mime) ?? "webm";
      const form = new FormData();
      form.set(
        "audio",
        new Blob([input.audio.bytes], { type: `audio/${container}` }),
        `clip.${container}`,
      );
      form.set(
        "definition",
        JSON.stringify({
          enhancedMode: { enabled: true, task: "transcribe" },
          // Left out, the service detects the language itself.
          ...(hinted ? { locales: [hinted] } : {}),
        }),
      );

      const started = Date.now();
      let response: Response;
      try {
        response = await fetchFn(url, {
          method: "POST",
          headers: { "Ocp-Apim-Subscription-Key": key },
          body: form,
          signal: AbortSignal.timeout(settings.timeoutMs),
        });
      } catch (error) {
        const timedOut =
          error instanceof Error &&
          (error.name === "TimeoutError" || error.name === "AbortError");
        throw new AiClientError(
          timedOut ? "azure_timeout" : "azure_unreachable",
          true,
        );
      }
      // The response body of an error is never read: it could repeat input.
      if (response.status === 429)
        throw new AiClientError("azure_rate_limited", true);
      if (!response.ok) {
        throw new AiClientError(
          `azure_http_${response.status}`,
          response.status >= 500 || response.status === 408,
        );
      }
      let body: unknown;
      try {
        body = await response.json();
      } catch {
        throw new AiClientError("azure_invalid_output", true);
      }
      const heard = readResponse(body);
      if (!heard) throw new AiClientError("azure_invalid_output", true);

      const language =
        (heard.locale ? languageOfLocale(heard.locale) : null) ??
        input.languageHint;
      // A language outside our list, and no hint to fall back on.
      if (!language) throw new AiClientError("azure_unknown_language", false);

      return {
        text: heard.text,
        language,
        // The API returns 0 for each phrase in this mode: no score.
        confidence: null,
        provider: AZURE_PROVIDER,
        modelId: MODEL_ID,
        modelVersion: AZURE_API_VERSION,
        durationMs: Date.now() - started,
      };
    },
  };
}
