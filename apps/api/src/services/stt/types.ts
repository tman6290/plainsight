import type { AiProcessResult, LanguageCode } from "@plainsight/shared";

// One interface for each way of turning a recording into text. The job worker
// depends on this file only, so a provider swaps without a change there.
//
// A provider throws an AiClientError (services/aiClient.ts) when it fails. Its
// `code` is a short name with no report text in it.

export interface TranscriptionInput {
  audio: { bytes: Uint8Array<ArrayBuffer>; mime: string };
  /** The language the observer chose, or null when they chose none. */
  languageHint: LanguageCode | null;
}

export interface Transcription {
  text: string;
  /** The language the provider heard, or the hint when it detects none. */
  language: LanguageCode;
  /** 0 to 1, or null when the provider gives no score. */
  confidence: number | null;
  /** The provider's `name`. */
  provider: string;
  /** Stored beside the transcript (ai_outputs.transcript_model_id and _version). */
  modelId: string;
  modelVersion: string;
  /** Time the provider took, in milliseconds. */
  durationMs: number;
  /**
   * Set by a provider whose one call also translated and triaged the report
   * (the model service). The worker then stores this result as it is and
   * makes no second call.
   */
  processed?: AiProcessResult;
}

export interface TranscriptionProvider {
  /** Lower case, digits, `_` and `-`. The value of STT_PROVIDER that picks it. */
  readonly name: string;
  /** False when a setting it needs is missing. The selector then skips it. */
  configured(): boolean;
  /** False for a language the provider must not get. Null: no hint was given. */
  supports(language: LanguageCode | null): boolean;
  transcribe(input: TranscriptionInput): Promise<Transcription>;
}
