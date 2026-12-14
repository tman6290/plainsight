import {
  aiProcessResultSchema,
  type AiProcessResult,
} from "@plainsight/shared";
import { AiClientError, type AiClient } from "../aiClient.js";
import type { TranscriptionProvider } from "./types.js";

// The default provider: the project's own model service, with open-source
// speech models on our machine. Its one call (POST /v1/process) transcribes,
// translates and triages, so the whole result travels in `processed` and the
// worker stores it unchanged.

export const LOCAL_PROVIDER = "local";

/** Checks the model service's answer against the shared schema (S6.3). */
export function parseProcessResult(body: unknown): AiProcessResult {
  const parsed = aiProcessResultSchema.safeParse(body);
  if (!parsed.success) throw new AiClientError("ai_invalid_output", true);
  return parsed.data;
}

export function createLocalProvider(ai: AiClient): TranscriptionProvider {
  return {
    name: LOCAL_PROVIDER,
    configured: () => true,
    supports: () => true,
    async transcribe(input) {
      const started = Date.now();
      const processed = parseProcessResult(
        await ai.process({
          audio: input.audio,
          text: null,
          languageHint: input.languageHint,
        }),
      );
      const transcript = processed.transcript;
      return {
        text: transcript?.text ?? "",
        language: transcript?.language ?? input.languageHint ?? "en",
        confidence: null,
        provider: LOCAL_PROVIDER,
        modelId: transcript?.model_id ?? "none",
        modelVersion: transcript?.model_version ?? "none",
        durationMs: processed.timings_ms.transcribe ?? Date.now() - started,
        processed,
      };
    },
  };
}
