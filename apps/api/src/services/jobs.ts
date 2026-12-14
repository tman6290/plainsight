import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { Pool, PoolClient } from "pg";
import {
  MAX_TEXT_CHARS,
  checkedTriage,
  languageCodeSchema,
  type AiProcessResult,
} from "@plainsight/shared";
import type { Logger } from "../log.js";
import { AiClientError, type AiClient } from "./aiClient.js";
import { createLocalProvider, parseProcessResult } from "./stt/local.js";
import { createProviderSelector, type ProviderSelector } from "./stt/select.js";
import {
  AI_OUTPUT_HASHED_COLUMNS,
  aiOutputSha256,
  appendAudit,
  auditEvents,
  type AiOutputHashedRow,
} from "./audit.js";

// The AI job queue. PostgreSQL holds it: a report's arrival inserts one row in
// the same transaction, and a worker claims rows with FOR UPDATE SKIP LOCKED.
// The worker runs inside the API process today. It needs a pool, an AI client
// and the audio folder, nothing else, so it can move to a process of its own.

/** Runs inside the transaction that inserts a new report. */
export async function enqueueAiJob(
  client: PoolClient,
  reportId: string,
): Promise<void> {
  await client.query(
    "INSERT INTO jobs (report_id) VALUES ($1) ON CONFLICT (report_id) DO NOTHING",
    [reportId],
  );
}

export interface JobWorkerOptions {
  pool: Pool;
  ai: AiClient;
  /**
   * Picks who transcribes a recording. Left out, each recording goes to the
   * model service through `ai`, in one call.
   */
  stt?: ProviderSelector;
  audioDir: string;
  logger: Logger;
  /** Wait before retry n (first entry: after the first failure). The last entry repeats. */
  backoffMs?: readonly number[];
  /** Idle wait between looks at the queue. */
  pollMs?: number;
  /** How long the whole queue rests after the AI service could not be reached. */
  unreachableWaitMs?: number;
}

export interface JobWorker {
  /** Claims and runs one job. False when the queue held none that was due. */
  runOnce(): Promise<boolean>;
  start(): void;
  stop(): Promise<void>;
}

interface ClaimedJob {
  job_id: string;
  report_id: string;
  attempts: number;
  max_attempts: number;
}

interface ReportInput {
  input_mode: "voice" | "text";
  language_hint: string | null;
  text: string | null;
  audio_path: string | null;
  audio_mime: string | null;
}

const DEFAULT_BACKOFF_MS = [5_000, 30_000] as const;
/** The code the AI client gives when no connection could be made at all. */
const UNREACHABLE = "ai_unreachable";

export function createJobWorker(options: JobWorkerOptions): JobWorker {
  const { pool, ai, audioDir, logger } = options;
  const backoffMs = options.backoffMs ?? DEFAULT_BACKOFF_MS;
  const pollMs = options.pollMs ?? 1_000;
  const unreachableWaitMs = options.unreachableWaitMs ?? 30_000;
  const stt =
    options.stt ??
    createProviderSelector({ fallback: createLocalProvider(ai), logger });

  let running = false;
  let loop: Promise<void> | null = null;
  let wake: (() => void) | null = null;

  async function claim(): Promise<ClaimedJob | null> {
    const claimed = await pool.query<ClaimedJob>(
      `UPDATE jobs
          SET state = 'running', attempts = attempts + 1, started_at = now(),
              finished_at = NULL
        WHERE job_id = (
                SELECT job_id FROM jobs
                 WHERE state = 'queued' AND run_after <= now()
                 ORDER BY run_after, job_id
                 FOR UPDATE SKIP LOCKED
                 LIMIT 1)
        RETURNING job_id, report_id, attempts, max_attempts`,
    );
    return claimed.rows[0] ?? null;
  }

  /**
   * `note` gains log fields when a provider other than the default took part:
   * who transcribed, and why a provider was passed over. Names and codes only.
   */
  async function callAi(
    reportId: string,
    note: Record<string, string>,
  ): Promise<AiProcessResult> {
    const found = await pool.query<ReportInput>(
      "SELECT input_mode, language_hint, text, audio_path, audio_mime FROM reports WHERE report_id = $1",
      [reportId],
    );
    const report = found.rows[0];
    if (!report) throw new AiClientError("report_missing", false);

    const hint = languageCodeSchema.safeParse(report.language_hint);
    let audio: { bytes: Uint8Array<ArrayBuffer>; mime: string } | null = null;
    if (report.input_mode === "voice") {
      if (!report.audio_path || !report.audio_mime)
        throw new AiClientError("audio_missing", false);
      try {
        const file = await readFile(join(audioDir, report.audio_path));
        audio = { bytes: new Uint8Array(file), mime: report.audio_mime };
      } catch {
        throw new AiClientError("audio_missing", false);
      }
    }

    const checked = (result: AiProcessResult): AiProcessResult => ({
      ...result,
      triage: checkedTriage(result.triage),
    });
    const languageHint = hint.success ? hint.data : null;

    if (!audio) {
      // A typed report skips transcription and still gets translation and triage.
      return checked(
        parseProcessResult(
          await ai.process({ audio: null, text: report.text, languageHint }),
        ),
      );
    }

    const provider = stt.pick(languageHint);
    if (provider !== stt.fallback) {
      // Another provider gives the transcript. The model service then
      // translates and triages its text, as it does for a typed report.
      let serviceCall = false;
      try {
        const heard = await provider.transcribe({ audio, languageHint });
        if (heard.text.trim().length === 0)
          throw new AiClientError("stt_empty_transcript", false);
        if (heard.text.length > MAX_TEXT_CHARS)
          throw new AiClientError("stt_transcript_too_long", false);
        serviceCall = true;
        const rest = parseProcessResult(
          await ai.process({
            audio: null,
            text: heard.text,
            languageHint: heard.language,
          }),
        );
        note.stt = provider.name;
        return checked({
          ...rest,
          transcript: {
            text: heard.text,
            language: heard.language,
            model_id: heard.modelId,
            model_version: heard.modelVersion,
          },
          timings_ms: { ...rest.timings_ms, transcribe: heard.durationMs },
        });
      } catch (error) {
        const known = error instanceof AiClientError;
        // The model service itself is down or failing: the default provider
        // would meet the same fault, so the job's own retry rule decides.
        if (serviceCall && (!known || error.retryable)) throw error;
        // Anything else (a timeout, a rate limit, an error answer, a refused
        // recording, no text, text too long for the service) costs the
        // provider this report, not the report its transcript.
        note.stt = stt.fallback.name;
        note.stt_fallback_from = provider.name;
        note.stt_code = known ? error.code : "stt_error";
      }
    }

    // The default provider: the model service does the whole report in one call.
    const heard = await stt.fallback.transcribe({ audio, languageHint });
    if (!heard.processed) throw new AiClientError("ai_invalid_output", true);
    return checked(heard.processed);
  }

  async function store(
    job: ClaimedJob,
    result: AiProcessResult,
  ): Promise<void> {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const inserted = await client.query<
        AiOutputHashedRow & { created_at: Date }
      >(
        `INSERT INTO ai_outputs
           (report_id, transcript_text, transcript_language, transcript_model_id,
            transcript_model_version, translation_text, translation_model_id,
            translation_model_version, category, severity, confidence, reason,
            triage_model_id, triage_model_version, abstained, timings_ms)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)
         ON CONFLICT (report_id) DO NOTHING
         RETURNING ${AI_OUTPUT_HASHED_COLUMNS}, created_at`,
        [
          job.report_id,
          result.transcript?.text ?? null,
          result.transcript?.language ?? null,
          result.transcript?.model_id ?? null,
          result.transcript?.model_version ?? null,
          result.translation_en?.text ?? null,
          result.translation_en?.model_id ?? null,
          result.translation_en?.model_version ?? null,
          result.triage.category,
          result.triage.severity,
          result.triage.confidence,
          result.triage.reason,
          result.triage.model_id,
          result.triage.model_version,
          result.triage.abstained,
          JSON.stringify(result.timings_ms),
        ],
      );
      // The entry holds a hash of the stored output, read back from the
      // database, and none of its text (S4.4, S4.9).
      const row = inserted.rows[0];
      if (row)
        await appendAudit(
          client,
          auditEvents.aiOutputAttached(
            row.report_id,
            await aiOutputSha256(row),
            row.created_at,
          ),
        );
      await client.query(
        "UPDATE jobs SET state = 'succeeded', finished_at = now(), last_error = NULL WHERE job_id = $1",
        [job.job_id],
      );
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async function fail(job: ClaimedJob, error: unknown): Promise<string> {
    const known = error instanceof AiClientError;
    const code = known ? error.code : "worker_error";
    if (code === UNREACHABLE) {
      // The service is down, restarting or still loading its models. That says
      // nothing about this report, so the attempt is not counted, and every
      // waiting job rests: one failed call a round, not one per job. The
      // reports stay "with the AI" and run once the service answers.
      await pool.query(
        `UPDATE jobs SET state = 'queued', attempts = GREATEST(attempts - 1, 0),
                last_error = $2
          WHERE job_id = $1`,
        [job.job_id, code],
      );
      await pool.query(
        `UPDATE jobs SET run_after = now() + ($1 * interval '1 millisecond')
          WHERE state = 'queued'
            AND run_after < now() + ($1 * interval '1 millisecond')`,
        [unreachableWaitMs],
      );
      return "waiting";
    }
    const retry =
      (known ? error.retryable : true) && job.attempts < job.max_attempts;
    if (retry) {
      const wait =
        backoffMs[Math.min(job.attempts - 1, backoffMs.length - 1)] ?? 0;
      await pool.query(
        `UPDATE jobs SET state = 'queued', last_error = $2,
                run_after = now() + ($3 * interval '1 millisecond')
          WHERE job_id = $1`,
        [job.job_id, code, wait],
      );
      return "queued";
    }
    await pool.query(
      "UPDATE jobs SET state = 'failed', last_error = $2, finished_at = now() WHERE job_id = $1",
      [job.job_id, code],
    );
    return "failed";
  }

  async function runOnce(): Promise<boolean> {
    const job = await claim();
    if (!job) return false;
    const started = Date.now();
    let state = "succeeded";
    let code = "";
    const note: Record<string, string> = {};
    try {
      await store(job, await callAi(job.report_id, note));
    } catch (error) {
      state = await fail(job, error);
      code = error instanceof AiClientError ? error.code : "worker_error";
    }
    // Timings and ids only (S6.7): no report text, no audio path.
    logger.info("ai_job", {
      job_id: Number(job.job_id),
      state,
      attempt: job.attempts,
      ms: Date.now() - started,
      ...(code ? { code } : {}),
      ...note,
    });
    return true;
  }

  async function run(): Promise<void> {
    // A crash can leave a job marked running. One worker runs per API process,
    // so a running job at start belongs to nobody.
    await pool
      .query(
        `UPDATE jobs SET state = CASE WHEN attempts >= max_attempts THEN 'failed' ELSE 'queued' END,
                last_error = 'worker_restarted'
          WHERE state = 'running'`,
      )
      .catch(() => undefined);
    // A job that failed only because the service could not be reached (the
    // rule before prompt 08's follow-up) gets its turn again.
    await pool
      .query(
        `UPDATE jobs SET state = 'queued', attempts = 0, run_after = now(),
                finished_at = NULL
          WHERE state = 'failed' AND last_error = $1`,
        [UNREACHABLE],
      )
      .catch(() => undefined);
    while (running) {
      let worked = false;
      try {
        worked = await runOnce();
      } catch {
        logger.error("ai_worker_error", {});
      }
      if (!worked && running) {
        await new Promise<void>((resolve) => {
          const timer = setTimeout(resolve, pollMs);
          wake = () => {
            clearTimeout(timer);
            resolve();
          };
        });
        wake = null;
      }
    }
  }

  return {
    runOnce,
    start() {
      if (running) return;
      running = true;
      loop = run();
    },
    async stop() {
      running = false;
      wake?.();
      await loop;
      loop = null;
    },
  };
}
