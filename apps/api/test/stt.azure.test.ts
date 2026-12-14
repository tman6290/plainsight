import { describe, expect, it } from "vitest";
import { AiClientError } from "../src/services/aiClient.js";
import {
  AZURE_API_VERSION,
  azureSettingsFromEnv,
  createAzureProvider,
  type AzureSpeechSettings,
} from "../src/services/stt/azure.js";
import { LOCAL_PROVIDER } from "../src/services/stt/local.js";
import { createFakeProvider } from "../src/services/stt/fake.js";
import { createProviderSelector } from "../src/services/stt/select.js";
import { silentLogger } from "../src/log.js";

// No test here reaches Azure. Each one hands the provider its own fetch.

// Not a real key: the team has none. A marker to look for in errors.
const KEY = "test-marker-not-a-key";
const SETTINGS: AzureSpeechSettings = {
  key: KEY,
  endpoint: "https://example-resource.cognitiveservices.azure.com",
  timeoutMs: 5000,
};

const audio = {
  bytes: new Uint8Array([1, 2, 3, 4]),
  mime: "audio/webm;codecs=opus",
};

interface Seen {
  url: string;
  init: RequestInit;
}

function mockFetch(answer: (seen: Seen) => Response | Promise<Response>): {
  fetchFn: typeof fetch;
  calls: Seen[];
} {
  const calls: Seen[] = [];
  const fetchFn = (async (
    input: string | URL | Request,
    init?: RequestInit,
  ) => {
    const seen = { url: String(input), init: init ?? {} };
    calls.push(seen);
    return answer(seen);
  }) as typeof fetch;
  return { fetchFn, calls };
}

const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });

const yorubaAnswer = {
  durationMilliseconds: 9000,
  combinedPhrases: [{ text: "Ẹ kú àárọ̀, ẹ ṣé púpọ̀." }],
  phrases: [
    {
      offsetMilliseconds: 0,
      durationMilliseconds: 6000,
      text: "Ẹ kú àárọ̀,",
      locale: "yo-ng",
      confidence: 0,
    },
    {
      offsetMilliseconds: 6000,
      durationMilliseconds: 3000,
      text: "ẹ ṣé púpọ̀.",
      locale: "en-ng",
      confidence: 0,
    },
  ],
};

async function failure(run: Promise<unknown>): Promise<AiClientError> {
  try {
    await run;
  } catch (error) {
    if (error instanceof AiClientError) return error;
    throw error;
  }
  throw new Error("expected a failure");
}

describe("Azure speech settings", () => {
  it("reads nothing from an empty environment", () => {
    expect(azureSettingsFromEnv({})).toEqual({
      key: null,
      endpoint: null,
      timeoutMs: 60_000,
    });
  });

  it("treats empty values as missing, as .env.example ships them", () => {
    const settings = azureSettingsFromEnv({
      AZURE_SPEECH_KEY: "",
      AZURE_SPEECH_ENDPOINT: "  ",
      AZURE_SPEECH_TIMEOUT_MS: "nonsense",
    });
    expect(settings.key).toBeNull();
    expect(settings.endpoint).toBeNull();
    expect(settings.timeoutMs).toBe(60_000);
  });
});

describe("Azure provider: off by default", () => {
  it.each([
    ["no key", { ...SETTINGS, key: null }],
    ["no endpoint", { ...SETTINGS, endpoint: null }],
    ["an endpoint without https", { ...SETTINGS, endpoint: "http://x.test" }],
    ["an endpoint that is no URL", { ...SETTINGS, endpoint: "not a url" }],
  ])(
    "is not configured with %s, and makes no call",
    async (_name, settings) => {
      const { fetchFn, calls } = mockFetch(() => json(yorubaAnswer));
      const provider = createAzureProvider(settings, fetchFn);
      expect(provider.configured()).toBe(false);
      const error = await failure(
        provider.transcribe({ audio, languageHint: "yo" }),
      );
      expect(error.code).toBe("azure_not_configured");
      expect(calls).toHaveLength(0);
    },
  );

  it("the selector skips it when a variable is missing, even when STT_PROVIDER names it", () => {
    const local = createFakeProvider({ name: LOCAL_PROVIDER });
    const selector = createProviderSelector({
      fallback: local,
      providers: [createAzureProvider(azureSettingsFromEnv({}))],
      settings: { provider: "azure", byLanguage: { yo: "azure" } },
      logger: silentLogger,
    });
    expect(selector.pick("yo")).toBe(local);
    expect(selector.pick(null)).toBe(local);
  });

  it("with both variables set it still runs only when a setting names it", () => {
    const local = createFakeProvider({ name: LOCAL_PROVIDER });
    const azure = createAzureProvider(SETTINGS);
    expect(
      createProviderSelector({
        fallback: local,
        providers: [azure],
        logger: silentLogger,
      }).pick("yo"),
    ).toBe(local);
    expect(
      createProviderSelector({
        fallback: local,
        providers: [azure],
        settings: { provider: LOCAL_PROVIDER, byLanguage: { yo: "azure" } },
        logger: silentLogger,
      }).pick("yo"),
    ).toBe(azure);
  });

  it("Pidgin never goes to Azure, whatever the settings say", async () => {
    const local = createFakeProvider({ name: LOCAL_PROVIDER });
    const { fetchFn, calls } = mockFetch(() => json(yorubaAnswer));
    const azure = createAzureProvider(SETTINGS, fetchFn);
    const selector = createProviderSelector({
      fallback: local,
      providers: [azure],
      settings: { provider: "azure", byLanguage: { pcm: "azure" } },
      logger: silentLogger,
    });
    expect(azure.supports("pcm")).toBe(false);
    expect(selector.pick("pcm")).toBe(local);
    expect(selector.pick("ha")).toBe(azure);
    // Called directly with Pidgin, it refuses before any request.
    const error = await failure(
      azure.transcribe({ audio, languageHint: "pcm" }),
    );
    expect(error.code).toBe("azure_unsupported_language");
    expect(calls).toHaveLength(0);
  });
});

describe("Azure provider: the request", () => {
  it("posts the recording and an LLM Speech definition to the documented address", async () => {
    const { fetchFn, calls } = mockFetch(() => json(yorubaAnswer));
    await createAzureProvider(SETTINGS, fetchFn).transcribe({
      audio,
      languageHint: "yo",
    });
    expect(calls).toHaveLength(1);
    const call = calls[0];
    expect(call?.url).toBe(
      `https://example-resource.cognitiveservices.azure.com/speechtotext/transcriptions:transcribe?api-version=${AZURE_API_VERSION}`,
    );
    expect(call?.init.method).toBe("POST");
    expect(call?.init.headers).toEqual({ "Ocp-Apim-Subscription-Key": KEY });
    const form = call?.init.body as FormData;
    expect(JSON.parse(form.get("definition") as string)).toEqual({
      enhancedMode: { enabled: true, task: "transcribe" },
      locales: ["yo-NG"],
    });
    const file = form.get("audio") as File;
    expect(file.name).toBe("clip.webm");
    expect(file.type).toBe("audio/webm");
    expect(new Uint8Array(await file.arrayBuffer())).toEqual(audio.bytes);
    // Two fields, nothing else: no report id, no device id, no polling unit.
    expect([...form.keys()].sort()).toEqual(["audio", "definition"]);
  });

  it("sends no locale when the observer chose no language, so the service detects it", async () => {
    const { fetchFn, calls } = mockFetch(() => json(yorubaAnswer));
    await createAzureProvider(SETTINGS, fetchFn).transcribe({
      audio: { ...audio, mime: "audio/mp4" },
      languageHint: null,
    });
    const form = calls[0]?.init.body as FormData;
    expect(JSON.parse(form.get("definition") as string)).toEqual({
      enhancedMode: { enabled: true, task: "transcribe" },
    });
    expect((form.get("audio") as File).name).toBe("clip.mp4");
  });

  it("keeps a path already on the endpoint out of the call's address", async () => {
    const { fetchFn, calls } = mockFetch(() => json(yorubaAnswer));
    await createAzureProvider(
      { ...SETTINGS, endpoint: `${SETTINGS.endpoint ?? ""}/` },
      fetchFn,
    ).transcribe({ audio, languageHint: "ha" });
    expect(calls[0]?.url).toContain(
      ".azure.com/speechtotext/transcriptions:transcribe?",
    );
  });
});

describe("Azure provider: the answer", () => {
  it("returns the text, the language heard most, no confidence and the provider's name", async () => {
    const { fetchFn } = mockFetch(() => json(yorubaAnswer));
    const heard = await createAzureProvider(SETTINGS, fetchFn).transcribe({
      audio,
      languageHint: null,
    });
    expect(heard).toMatchObject({
      text: "Ẹ kú àárọ̀, ẹ ṣé púpọ̀.",
      language: "yo",
      confidence: null,
      provider: "azure",
      modelId: "azure/llm-speech",
      modelVersion: AZURE_API_VERSION,
    });
    expect(heard.durationMs).toBeGreaterThanOrEqual(0);
    expect(heard.processed).toBeUndefined();
  });

  it("joins several combined phrases", async () => {
    const { fetchFn } = mockFetch(() =>
      json({
        combinedPhrases: [{ text: "Ndewo. " }, { text: "Ọ dị mma." }],
        phrases: [{ locale: "ig-NG", durationMilliseconds: 10 }],
      }),
    );
    const heard = await createAzureProvider(SETTINGS, fetchFn).transcribe({
      audio,
      languageHint: "ig",
    });
    expect(heard.text).toBe("Ndewo. Ọ dị mma.");
    expect(heard.language).toBe("ig");
  });

  it("the detected language wins over the hint; the hint serves when none is named", async () => {
    const provider = (body: unknown) =>
      createAzureProvider(SETTINGS, mockFetch(() => json(body)).fetchFn);
    const detected = await provider(yorubaAnswer).transcribe({
      audio,
      languageHint: "ha",
    });
    expect(detected.language).toBe("yo");
    const unnamed = await provider({
      combinedPhrases: [{ text: "ina kwana" }],
    }).transcribe({ audio, languageHint: "ha" });
    expect(unnamed.language).toBe("ha");
  });

  it("a language outside our list falls back on the hint, and fails with no hint", async () => {
    const french = {
      combinedPhrases: [{ text: "bonjour" }],
      phrases: [{ locale: "fr-FR", durationMilliseconds: 500 }],
    };
    const provider = createAzureProvider(
      SETTINGS,
      mockFetch(() => json(french)).fetchFn,
    );
    expect(
      (await provider.transcribe({ audio, languageHint: "en" })).language,
    ).toBe("en");
    const error = await failure(
      provider.transcribe({ audio, languageHint: null }),
    );
    expect(error.code).toBe("azure_unknown_language");
    expect(error.retryable).toBe(false);
  });

  it("returns an empty text as empty: the worker then passes the provider over", async () => {
    const { fetchFn } = mockFetch(() =>
      json({ combinedPhrases: [{ text: " " }], phrases: [] }),
    );
    const heard = await createAzureProvider(SETTINGS, fetchFn).transcribe({
      audio,
      languageHint: "yo",
    });
    expect(heard.text).toBe("");
  });
});

describe("Azure provider: failures", () => {
  it.each([
    [429, "azure_rate_limited", true],
    [400, "azure_http_400", false],
    [401, "azure_http_401", false],
    [403, "azure_http_403", false],
    [415, "azure_http_415", false],
    [408, "azure_http_408", true],
    [500, "azure_http_500", true],
    [503, "azure_http_503", true],
  ])("status %i becomes %s", async (status, code, retryable) => {
    const { fetchFn } = mockFetch(() =>
      json({ error: { message: `echo of input ${KEY}` } }, status),
    );
    const error = await failure(
      createAzureProvider(SETTINGS, fetchFn).transcribe({
        audio,
        languageHint: "yo",
      }),
    );
    expect(error.code).toBe(code);
    expect(error.retryable).toBe(retryable);
    // The code fits jobs.last_error, and carries nothing from the response.
    expect(error.code).toMatch(/^[a-z0-9_]{1,40}$/);
    expect(error.message).not.toContain(KEY);
  });

  it("a timeout becomes azure_timeout", async () => {
    const { fetchFn } = mockFetch(
      ({ init }) =>
        new Promise<Response>((_resolve, reject) => {
          init.signal?.addEventListener("abort", () =>
            reject(init.signal?.reason as Error),
          );
        }),
    );
    const error = await failure(
      createAzureProvider({ ...SETTINGS, timeoutMs: 30 }, fetchFn).transcribe({
        audio,
        languageHint: "yo",
      }),
    );
    expect(error.code).toBe("azure_timeout");
    expect(error.retryable).toBe(true);
  });

  it("no connection becomes azure_unreachable, with nothing of the cause", async () => {
    const { fetchFn } = mockFetch(() => {
      throw new TypeError(`fetch failed for ${KEY}`);
    });
    const error = await failure(
      createAzureProvider(SETTINGS, fetchFn).transcribe({
        audio,
        languageHint: "yo",
      }),
    );
    expect(error.code).toBe("azure_unreachable");
    expect(error.message).not.toContain(KEY);
  });

  it.each([
    ["a body that is not JSON", () => new Response("<html>", { status: 200 })],
    ["JSON of another shape", () => json({ text: "hello" })],
    ["a phrase with no text", () => json({ combinedPhrases: [{}] })],
  ])("%s becomes azure_invalid_output", async (_name, answer) => {
    const error = await failure(
      createAzureProvider(SETTINGS, mockFetch(answer).fetchFn).transcribe({
        audio,
        languageHint: "yo",
      }),
    );
    expect(error.code).toBe("azure_invalid_output");
  });
});
