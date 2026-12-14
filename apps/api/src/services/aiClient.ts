import type { LanguageCode } from "@plainsight/shared";

// The API's one door to the AI service (POST /v1/process). The worker depends
// on the interface, so tests swap in a fake and a later move to another
// process changes nothing here.

export interface AiInput {
  audio: { bytes: Uint8Array<ArrayBuffer>; mime: string } | null;
  text: string | null;
  languageHint: LanguageCode | null;
}

export interface AiClient {
  /** Returns the service's JSON body, unchecked. The worker validates it. */
  process(input: AiInput): Promise<unknown>;
}

/** `code` goes into jobs.last_error: lower case, digits and underscores only. */
export class AiClientError extends Error {
  constructor(
    readonly code: string,
    readonly retryable: boolean,
  ) {
    super(code);
    this.name = "AiClientError";
  }
}

export function createHttpAiClient(
  baseUrl: string,
  timeoutMs: number,
): AiClient {
  const url = new URL("/v1/process", baseUrl).toString();
  return {
    async process(input) {
      const form = new FormData();
      if (input.audio) {
        form.set(
          "audio",
          new Blob([input.audio.bytes], { type: input.audio.mime }),
          "clip",
        );
      }
      if (input.text !== null) form.set("text", input.text);
      if (input.languageHint !== null)
        form.set("language_hint", input.languageHint);

      let response: Response;
      try {
        response = await fetch(url, {
          method: "POST",
          body: form,
          signal: AbortSignal.timeout(timeoutMs),
        });
      } catch (error) {
        const timedOut =
          error instanceof Error &&
          (error.name === "TimeoutError" || error.name === "AbortError");
        throw new AiClientError(
          timedOut ? "ai_timeout" : "ai_unreachable",
          true,
        );
      }
      if (!response.ok) {
        // A 4xx means the service refused this input; a retry gets the same answer.
        const retryable = response.status >= 500 || response.status === 408;
        throw new AiClientError(`ai_http_${response.status}`, retryable);
      }
      try {
        return (await response.json()) as unknown;
      } catch {
        throw new AiClientError("ai_invalid_output", true);
      }
    },
  };
}
