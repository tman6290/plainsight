import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { queueSchema, type AiProcessResult } from "@plainsight/shared";
import {
  AiClientError,
  type AiClient,
  type AiInput,
} from "../src/services/aiClient.js";
import { createJobWorker, type JobWorker } from "../src/services/jobs.js";
import { silentLogger } from "../src/log.js";
import { createFakeProvider } from "../src/services/stt/fake.js";
import { createLocalProvider } from "../src/services/stt/local.js";
import { createProviderSelector } from "../src/services/stt/select.js";
import {
  createTestContext,
  dash,
  fixture,
  postReport,
  resetState,
  typedPayload,
  voicePayload,
  type TestContext,
} from "./helpers.js";

let ctx: TestContext;

beforeAll(() => {
  ctx = createTestContext();
});
afterAll(async () => {
  await ctx.close();
});
beforeEach(async () => {
  await resetState(ctx);
  ctx.logLines.length = 0;
});

const MODEL = { model_id: "test/model", model_version: "rev-1" };

function result(overrides: Partial<AiProcessResult> = {}): AiProcessResult {
  return {
    transcript: null,
    translation_en: null,
    triage: {
      category: "logistics_delay",
      severity: 2,
      confidence: 0.91,
      reason: "The report describes materials arriving late.",
      abstained: false,
      ...MODEL,
    },
    timings_ms: { triage: 12 },
    ...overrides,
  };
}

/** A fake AI service: answers from a list, one entry per call. */
function fakeAi(answers: Array<unknown | Error>): AiClient & {
  calls: AiInput[];
} {
  const calls: AiInput[] = [];
  return {
    calls,
    process(input) {
      calls.push(input);
      const answer = answers[Math.min(calls.length - 1, answers.length - 1)];
      return answer instanceof Error
        ? Promise.reject(answer)
        : Promise.resolve(answer);
    },
  };
}

function worker(ai: AiClient, lines?: string[]): JobWorker {
  return createJobWorker({
    pool: ctx.pool,
    ai,
    audioDir: ctx.config.audioDir,
    logger: lines
      ? {
          info: (event, fields) =>
            lines.push(JSON.stringify({ event, ...fields })),
          error: (event, fields) =>
            lines.push(JSON.stringify({ event, ...fields })),
        }
      : silentLogger,
    backoffMs: [0],
  });
}

async function job(reportId: string) {
  const found = await ctx.pool.query<{
    state: string;
    attempts: number;
    last_error: string | null;
  }>("SELECT state, attempts, last_error FROM jobs WHERE report_id = $1", [
    reportId,
  ]);
  return found.rows[0];
}

async function listed(reportId: string) {
  const res = await dash(ctx.app).get("/v1/reports").expect(200);
  const item = queueSchema
    .parse(res.body)
    .reports.find((report) => report.report_id === reportId);
  if (!item) throw new Error("report not listed");
  return item;
}

describe("AI job queue", () => {
  it("enqueues one job when a report arrives, and none for a repeated upload", async () => {
    const payload = typedPayload();
    await postReport(ctx.app, payload).expect(201);
    await postReport(ctx.app, payload).expect(200);
    const count = await ctx.pool.query<{ n: string }>(
      "SELECT count(*) AS n FROM jobs",
    );
    expect(Number(count.rows[0]?.n)).toBe(1);
    expect(await job(payload.report_id)).toMatchObject({
      state: "queued",
      attempts: 0,
    });
    expect((await listed(payload.report_id)).ai).toEqual({
      state: "queued",
      transcript: null,
      translation_en: null,
      triage: null,
    });
  });

  it("success: a typed report gets a category and no transcript", async () => {
    const payload = typedPayload();
    await postReport(ctx.app, payload).expect(201);
    const ai = fakeAi([result()]);
    expect(await worker(ai).runOnce()).toBe(true);

    expect(ai.calls[0]).toEqual({
      audio: null,
      text: payload.text,
      languageHint: "en",
    });
    expect(await job(payload.report_id)).toMatchObject({
      state: "succeeded",
      attempts: 1,
      last_error: null,
    });
    const item = await listed(payload.report_id);
    expect(item.ai?.state).toBe("succeeded");
    expect(item.ai?.transcript).toBeNull();
    expect(item.ai?.triage).toMatchObject({
      category: "logistics_delay",
      severity: 2,
      abstained: false,
      model_id: "test/model",
      model_version: "rev-1",
    });
    expect(await worker(ai).runOnce()).toBe(false);
  });

  it("success: a voice report sends its audio and stores transcript and translation", async () => {
    const audio = fixture("tone.webm");
    const payload = await voicePayload(audio, "audio/webm;codecs=opus");
    await postReport(ctx.app, payload, audio).expect(201);
    const ai = fakeAi([
      result({
        transcript: { text: "kayan zabe sun makara", language: "ha", ...MODEL },
        translation_en: { text: "The materials came late.", ...MODEL },
      }),
    ]);
    await worker(ai).runOnce();

    expect(ai.calls[0]?.text).toBeNull();
    expect(ai.calls[0]?.languageHint).toBe("ha");
    expect(ai.calls[0]?.audio?.bytes.length).toBe(audio.length);
    const item = await listed(payload.report_id);
    expect(item.ai?.transcript).toMatchObject({
      text: "kayan zabe sun makara",
      language: "ha",
    });
    expect(item.ai?.translation_en?.text).toBe("The materials came late.");
  });

  it("retry: a failed call goes back to the queue and the next attempt succeeds", async () => {
    const payload = typedPayload();
    await postReport(ctx.app, payload).expect(201);
    const ai = fakeAi([new AiClientError("ai_http_503", true), result()]);
    const w = worker(ai);

    await w.runOnce();
    expect(await job(payload.report_id)).toMatchObject({
      state: "queued",
      attempts: 1,
      last_error: "ai_http_503",
    });
    await w.runOnce();
    expect(await job(payload.report_id)).toMatchObject({
      state: "succeeded",
      attempts: 2,
      last_error: null,
    });
  });

  it("retry waits for the backoff", async () => {
    const payload = typedPayload();
    await postReport(ctx.app, payload).expect(201);
    const ai = fakeAi([new AiClientError("ai_http_503", true), result()]);
    const slow = createJobWorker({
      pool: ctx.pool,
      ai,
      audioDir: ctx.config.audioDir,
      logger: silentLogger,
      backoffMs: [60_000],
    });
    await slow.runOnce();
    expect(await slow.runOnce()).toBe(false);
    expect(ai.calls.length).toBe(1);
  });

  it("failure: three failed attempts end as failed, and the list shows the state", async () => {
    const payload = typedPayload();
    await postReport(ctx.app, payload).expect(201);
    const ai = fakeAi([new AiClientError("ai_http_500", true)]);
    const w = worker(ai);
    await w.runOnce();
    await w.runOnce();
    await w.runOnce();
    expect(await w.runOnce()).toBe(false);

    expect(ai.calls.length).toBe(3);
    expect(await job(payload.report_id)).toMatchObject({
      state: "failed",
      attempts: 3,
      last_error: "ai_http_500",
    });
    expect((await listed(payload.report_id)).ai).toEqual({
      state: "failed",
      transcript: null,
      translation_en: null,
      triage: null,
    });
  });

  it("an unreachable service spends no attempt: the report waits, however long", async () => {
    const payload = typedPayload();
    await postReport(ctx.app, payload).expect(201);
    const down = new AiClientError("ai_unreachable", true);
    const ai = fakeAi([down, down, down, down, down, result()]);
    const w = createJobWorker({
      pool: ctx.pool,
      ai,
      audioDir: ctx.config.audioDir,
      logger: silentLogger,
      backoffMs: [0],
      unreachableWaitMs: 0,
    });
    // Five rounds with the service down: more than max_attempts.
    for (let round = 0; round < 5; round += 1) await w.runOnce();
    expect(await job(payload.report_id)).toMatchObject({
      state: "queued",
      attempts: 0,
      last_error: "ai_unreachable",
    });
    expect((await listed(payload.report_id)).ai?.state).toBe("queued");

    await w.runOnce();
    expect(await job(payload.report_id)).toMatchObject({
      state: "succeeded",
      attempts: 1,
      last_error: null,
    });
  });

  it("an unreachable service rests the whole queue: one call a round, not one per job", async () => {
    const first = typedPayload();
    const second = typedPayload();
    await postReport(ctx.app, first).expect(201);
    await postReport(ctx.app, second).expect(201);
    const ai = fakeAi([new AiClientError("ai_unreachable", true), result()]);
    const w = createJobWorker({
      pool: ctx.pool,
      ai,
      audioDir: ctx.config.audioDir,
      logger: silentLogger,
      unreachableWaitMs: 60_000,
    });
    await w.runOnce();
    expect(await w.runOnce()).toBe(false);
    expect(ai.calls.length).toBe(1);
    expect((await job(second.report_id))?.state).toBe("queued");
  });

  it("a job that failed as unreachable under the old rule runs again when the worker starts", async () => {
    const payload = typedPayload();
    await postReport(ctx.app, payload).expect(201);
    await ctx.pool.query(
      "UPDATE jobs SET state = 'failed', attempts = 3, last_error = 'ai_unreachable', finished_at = now() WHERE report_id = $1",
      [payload.report_id],
    );
    const w = createJobWorker({
      pool: ctx.pool,
      ai: fakeAi([result()]),
      audioDir: ctx.config.audioDir,
      logger: silentLogger,
      pollMs: 10,
    });
    w.start();
    for (let i = 0; i < 100; i += 1) {
      if ((await job(payload.report_id))?.state === "succeeded") break;
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    await w.stop();
    expect(await job(payload.report_id)).toMatchObject({
      state: "succeeded",
      attempts: 1,
    });
  });

  it("failure: a refused input fails at once, with no retry", async () => {
    const payload = typedPayload();
    await postReport(ctx.app, payload).expect(201);
    const ai = fakeAi([new AiClientError("ai_http_422", false)]);
    await worker(ai).runOnce();
    expect(await job(payload.report_id)).toMatchObject({
      state: "failed",
      attempts: 1,
      last_error: "ai_http_422",
    });
  });

  it("S6.3: output that does not fit the schema is retried, never stored", async () => {
    const payload = typedPayload();
    await postReport(ctx.app, payload).expect(201);
    const ai = fakeAi([{ triage: { category: "logistics_delay" } }]);
    await worker(ai).runOnce();
    expect(await job(payload.report_id)).toMatchObject({
      state: "queued",
      last_error: "ai_invalid_output",
    });
    const stored = await ctx.pool.query("SELECT 1 FROM ai_outputs");
    expect(stored.rowCount).toBe(0);
  });

  it("S6.3: a category outside the list becomes an abstention", async () => {
    const payload = typedPayload();
    await postReport(ctx.app, payload).expect(201);
    const base = result();
    const ai = fakeAi([
      { ...base, triage: { ...base.triage, category: "fraud_confirmed" } },
    ]);
    await worker(ai).runOnce();
    expect((await listed(payload.report_id)).ai?.triage).toMatchObject({
      category: null,
      severity: null,
      abstained: true,
    });
  });

  it("two workers never run the same job", async () => {
    for (let i = 0; i < 6; i += 1)
      await postReport(ctx.app, typedPayload()).expect(201);
    const ai = fakeAi([result()]);
    const a = worker(ai);
    const b = worker(ai);
    await Promise.all([
      a.runOnce(),
      b.runOnce(),
      a.runOnce(),
      b.runOnce(),
      a.runOnce(),
      b.runOnce(),
    ]);
    const done = await ctx.pool.query<{ attempts: number }>(
      "SELECT attempts FROM jobs WHERE state = 'succeeded'",
    );
    expect(done.rowCount).toBe(6);
    expect(done.rows.every((row) => row.attempts === 1)).toBe(true);
    expect(ai.calls.length).toBe(6);
  });

  it("S6.7: the worker's log lines carry no report text and no audio path", async () => {
    const audio = fixture("tone.webm");
    const payload = await voicePayload(audio, "audio/webm;codecs=opus");
    await postReport(ctx.app, payload, audio).expect(201);
    const lines: string[] = [];
    const ai = fakeAi([
      result({
        transcript: { text: "kayan zabe sun makara", language: "ha", ...MODEL },
      }),
    ]);
    await worker(ai, lines).runOnce();
    const text = lines.join("\n");
    expect(lines.length).toBe(1);
    expect(text).toContain('"event":"ai_job"');
    expect(text).not.toContain("kayan");
    expect(text).not.toContain(payload.audio_sha256 ?? "x");
    expect(text).not.toContain("webm");
  });
});

describe("speech providers in the report flow", () => {
  it("a chosen provider transcribes; the model service translates and triages its text", async () => {
    const audio = fixture("tone.webm");
    const payload = await voicePayload(audio, "audio/webm;codecs=opus");
    await postReport(ctx.app, payload, audio).expect(201);

    // The model service's answer to text: no transcript of its own.
    const ai = fakeAi([
      result({
        translation_en: { text: "The materials came late.", ...MODEL },
      }),
    ]);
    const fake = createFakeProvider({
      answers: [
        {
          text: "kayan zabe sun makara",
          language: "ha",
          modelId: "fake/model",
          modelVersion: "v1",
          durationMs: 7,
        },
      ],
    });
    const w = createJobWorker({
      pool: ctx.pool,
      ai,
      stt: createProviderSelector({
        fallback: createLocalProvider(ai),
        providers: [fake],
        settings: { provider: "fake", byLanguage: {} },
        logger: silentLogger,
      }),
      audioDir: ctx.config.audioDir,
      logger: silentLogger,
      backoffMs: [0],
    });
    expect(await w.runOnce()).toBe(true);

    // The provider got the recording and the observer's language.
    expect(fake.calls).toHaveLength(1);
    expect(fake.calls[0]?.audio.bytes.length).toBe(audio.length);
    expect(fake.calls[0]?.audio.mime).toBe("audio/webm;codecs=opus");
    expect(fake.calls[0]?.languageHint).toBe("ha");
    // The model service got the text, never the audio.
    expect(ai.calls).toEqual([
      { audio: null, text: "kayan zabe sun makara", languageHint: "ha" },
    ]);

    expect(await job(payload.report_id)).toMatchObject({
      state: "succeeded",
      attempts: 1,
    });
    const item = await listed(payload.report_id);
    expect(item.ai?.transcript).toEqual({
      text: "kayan zabe sun makara",
      language: "ha",
      model_id: "fake/model",
      model_version: "v1",
    });
    expect(item.ai?.translation_en?.text).toBe("The materials came late.");
    expect(item.ai?.triage?.category).toBe("logistics_delay");
    const stored = await ctx.pool.query<{ timings_ms: Record<string, number> }>(
      "SELECT timings_ms FROM ai_outputs WHERE report_id = $1",
      [payload.report_id],
    );
    expect(stored.rows[0]?.timings_ms).toEqual({ triage: 12, transcribe: 7 });
  });

  it("with no provider chosen the flow is the old one: one call, audio in, the service's result stored as it came", async () => {
    const audio = fixture("tone.webm");
    const payload = await voicePayload(audio, "audio/webm;codecs=opus");
    await postReport(ctx.app, payload, audio).expect(201);
    const answer = result({
      transcript: { text: "kayan zabe sun makara", language: "ha", ...MODEL },
      translation_en: { text: "The materials came late.", ...MODEL },
      timings_ms: { decode: 3, transcribe: 40, translate: 9, triage: 12 },
    });
    const ai = fakeAi([answer]);
    const fake = createFakeProvider();
    const w = createJobWorker({
      pool: ctx.pool,
      ai,
      // The provider exists, and no setting names it.
      stt: createProviderSelector({
        fallback: createLocalProvider(ai),
        providers: [fake],
        logger: silentLogger,
      }),
      audioDir: ctx.config.audioDir,
      logger: silentLogger,
      backoffMs: [0],
    });
    await w.runOnce();

    expect(fake.calls).toHaveLength(0);
    expect(ai.calls).toHaveLength(1);
    expect(ai.calls[0]?.text).toBeNull();
    expect(ai.calls[0]?.languageHint).toBe("ha");
    expect(ai.calls[0]?.audio?.bytes.length).toBe(audio.length);
    const item = await listed(payload.report_id);
    expect(item.ai?.transcript).toEqual(answer.transcript);
    expect(item.ai?.translation_en).toEqual(answer.translation_en);
    const stored = await ctx.pool.query<{ timings_ms: Record<string, number> }>(
      "SELECT timings_ms FROM ai_outputs WHERE report_id = $1",
      [payload.report_id],
    );
    expect(stored.rows[0]?.timings_ms).toEqual(answer.timings_ms);
  });

  /** A worker whose settings name the given provider, with the log kept. */
  function chosen(
    ai: AiClient,
    provider: ReturnType<typeof createFakeProvider>,
    lines: string[] = [],
  ): JobWorker {
    const keep = (event: string, fields?: object) =>
      void lines.push(JSON.stringify({ event, ...fields }));
    return createJobWorker({
      pool: ctx.pool,
      ai,
      stt: createProviderSelector({
        fallback: createLocalProvider(ai),
        providers: [provider],
        settings: { provider: provider.name, byLanguage: {} },
        logger: silentLogger,
      }),
      audioDir: ctx.config.audioDir,
      logger: { info: keep, error: keep },
      backoffMs: [0],
    });
  }

  async function voiceReport() {
    const audio = fixture("tone.webm");
    const payload = await voicePayload(audio, "audio/webm;codecs=opus");
    await postReport(ctx.app, payload, audio).expect(201);
    return { audio, payload };
  }

  const serviceAnswer = () =>
    result({
      transcript: { text: "kayan zabe sun makara", language: "ha", ...MODEL },
      translation_en: { text: "The materials came late.", ...MODEL },
    });

  it.each([
    ["a rate limit", new AiClientError("azure_rate_limited", true)],
    ["a timeout", new AiClientError("azure_timeout", true)],
    ["a refused recording", new AiClientError("azure_http_400", false)],
    ["an unexpected fault", new Error("boom")],
  ])(
    "fallback: %s at the provider hands the recording to the default provider",
    async (_name, fault) => {
      const { audio, payload } = await voiceReport();
      const ai = fakeAi([serviceAnswer()]);
      const fake = createFakeProvider({ name: "cloud", answers: [fault] });
      const lines: string[] = [];
      await chosen(ai, fake, lines).runOnce();

      expect(fake.calls).toHaveLength(1);
      // One call to the model service, with the audio: the old path.
      expect(ai.calls).toHaveLength(1);
      expect(ai.calls[0]?.audio?.bytes.length).toBe(audio.length);
      expect(await job(payload.report_id)).toMatchObject({
        state: "succeeded",
        attempts: 1,
      });
      // The stored transcript names the model that produced it.
      const item = await listed(payload.report_id);
      expect(item.ai?.transcript).toMatchObject({
        text: "kayan zabe sun makara",
        model_id: "test/model",
      });
      // The log says who was passed over and why, in names and codes only.
      expect(lines).toHaveLength(1);
      expect(JSON.parse(lines[0] ?? "{}")).toMatchObject({
        event: "ai_job",
        state: "succeeded",
        stt: "local",
        stt_fallback_from: "cloud",
        stt_code: fault instanceof AiClientError ? fault.code : "stt_error",
      });
      expect(lines[0]).not.toContain("kayan");
      expect(lines[0]).not.toContain("boom");
    },
  );

  it.each([
    ["no text", "   ", "stt_empty_transcript"],
    [
      "text too long for the service",
      "a".repeat(2001),
      "stt_transcript_too_long",
    ],
  ])(
    "fallback: a provider that returns %s is passed over",
    async (_name, text, code) => {
      const { payload } = await voiceReport();
      const ai = fakeAi([serviceAnswer()]);
      const lines: string[] = [];
      await chosen(
        ai,
        createFakeProvider({ name: "cloud", answers: [{ text }] }),
        lines,
      ).runOnce();
      expect(ai.calls).toHaveLength(1);
      expect(ai.calls[0]?.audio).not.toBeNull();
      expect(await job(payload.report_id)).toMatchObject({
        state: "succeeded",
      });
      expect(lines[0]).toContain(`"stt_code":"${code}"`);
    },
  );

  it("fallback: the model service refusing the provider's text sends the audio to the default provider", async () => {
    const { payload } = await voiceReport();
    const ai = fakeAi([
      new AiClientError("ai_http_422", false),
      serviceAnswer(),
    ]);
    const lines: string[] = [];
    await chosen(ai, createFakeProvider({ name: "cloud" }), lines).runOnce();
    expect(ai.calls).toHaveLength(2);
    expect(ai.calls[0]?.audio).toBeNull();
    expect(ai.calls[1]?.audio).not.toBeNull();
    expect(await job(payload.report_id)).toMatchObject({ state: "succeeded" });
    expect(lines[0]).toContain('"stt_code":"ai_http_422"');
  });

  it("no fallback when the model service is down: the job waits, as it does today", async () => {
    const { payload } = await voiceReport();
    const ai = fakeAi([new AiClientError("ai_unreachable", true)]);
    const fake = createFakeProvider({ name: "cloud" });
    await chosen(ai, fake).runOnce();
    // One call for the text; no second call with the audio.
    expect(ai.calls).toHaveLength(1);
    expect(await job(payload.report_id)).toMatchObject({
      state: "queued",
      attempts: 0,
      last_error: "ai_unreachable",
    });
  });

  it("the log names the provider that transcribed, and nothing of the report", async () => {
    await voiceReport();
    const ai = fakeAi([result()]);
    const lines: string[] = [];
    await chosen(
      ai,
      createFakeProvider({
        name: "cloud",
        answers: [{ text: "kayan zabe sun makara", language: "ha" }],
      }),
      lines,
    ).runOnce();
    expect(lines).toHaveLength(1);
    expect(JSON.parse(lines[0] ?? "{}")).toMatchObject({ stt: "cloud" });
    expect(lines[0]).not.toContain("stt_fallback_from");
    expect(lines[0]).not.toContain("kayan");
  });

  it("with the default provider the log line holds the fields it held before", async () => {
    await voiceReport();
    const lines: string[] = [];
    await worker(fakeAi([serviceAnswer()]), lines).runOnce();
    expect(Object.keys(JSON.parse(lines[0] ?? "{}") as object).sort()).toEqual([
      "attempt",
      "event",
      "job_id",
      "ms",
      "state",
    ]);
  });
});
