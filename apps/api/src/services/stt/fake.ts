import type { LanguageCode } from "@plainsight/shared";
import type {
  Transcription,
  TranscriptionInput,
  TranscriptionProvider,
} from "./types.js";

// A provider for tests. It answers from a list, one entry per call, and
// remembers what it was asked. It never runs in the app: nothing registers it
// outside the tests.

export interface FakeProviderOptions {
  name?: string;
  configured?: boolean;
  /** Languages it refuses. */
  unsupported?: readonly LanguageCode[];
  /** One entry per call. The last entry repeats. An Error is thrown. */
  answers?: ReadonlyArray<Partial<Transcription> | Error>;
}

export interface FakeProvider extends TranscriptionProvider {
  calls: TranscriptionInput[];
}

export function createFakeProvider(
  options: FakeProviderOptions = {},
): FakeProvider {
  const name = options.name ?? "fake";
  const answers = options.answers ?? [{}];
  const calls: TranscriptionInput[] = [];
  return {
    name,
    calls,
    configured: () => options.configured ?? true,
    supports: (language) =>
      language === null || !(options.unsupported ?? []).includes(language),
    transcribe(input) {
      calls.push(input);
      const answer = answers[Math.min(calls.length - 1, answers.length - 1)];
      if (answer instanceof Error) return Promise.reject(answer);
      return Promise.resolve({
        text: "a fake transcript of the recording",
        language: input.languageHint ?? "en",
        confidence: null,
        provider: name,
        modelId: `${name}/model`,
        modelVersion: "test",
        durationMs: 1,
        ...answer,
      });
    },
  };
}
