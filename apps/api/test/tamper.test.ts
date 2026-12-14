import { createHash } from "node:crypto";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  canonicalJson,
  auditEntryHash,
  CSRF_HEADER,
  integrityStatusSchema,
  type AiProcessResult,
  type TamperReport,
} from "@plainsight/shared";
import { silentLogger } from "../src/log.js";
import {
  inTransaction,
  readAuditEntries,
  readAuditHead,
} from "../src/services/audit.js";
import { signCheckpoint } from "../src/services/checkpoints.js";
import { createJobWorker } from "../src/services/jobs.js";
import { runTamperCheck } from "../src/services/tamper.js";
import {
  createTestContext,
  dash,
  fixture,
  makeDevice,
  openSession,
  postReport,
  resetState,
  TEST_ORIGIN,
  typedPayload,
  voicePayload,
  type TestContext,
} from "./helpers.js";

// The tamper check (S4.6): two tests, each naming what failed and where.

let ctx: TestContext;
let reportId: string;

beforeAll(() => {
  ctx = createTestContext();
});
afterAll(async () => {
  await ctx.close();
});

const REPORT_TEXT = "Zanzibar-marker: materials came two hours late.";

const aiResult: AiProcessResult = {
  transcript: null,
  translation_en: null,
  triage: {
    category: "logistics_delay",
    severity: 2,
    confidence: 0.83,
    reason: "The report describes materials arriving late.",
    abstained: false,
    model_id: "test/model",
    model_version: "rev-1",
  },
  timings_ms: { triage: 12 },
};

beforeEach(async () => {
  await resetState(ctx);
  // Three reports, one of them a voice report with an AI output, and a checkpoint.
  await postReport(ctx.app, typedPayload()).expect(201);
  const payload = typedPayload({ pu_id: "SIM-00129", text: REPORT_TEXT });
  reportId = payload.report_id;
  await postReport(ctx.app, payload).expect(201);
  const audio = fixture("tone.webm");
  await postReport(
    ctx.app,
    await voicePayload(audio, "audio/webm"),
    audio,
  ).expect(201);
  const worker = createJobWorker({
    pool: ctx.apiPool,
    ai: { process: () => Promise.resolve(aiResult) },
    audioDir: ctx.config.audioDir,
    logger: silentLogger,
    backoffMs: [0],
  });
  while (await worker.runOnce());
  await signCheckpoint(ctx.apiPool, ctx.serverKey);
});

const check = (): Promise<TamperReport> => runTamperCheck(ctx.apiPool);

/** An edit behind the API, as an insider with database access would make it. */
const edit = (sql: string, values: unknown[] = []) =>
  ctx.pool.query(sql, values);

async function editLog(sql: string, values: unknown[]): Promise<void> {
  await inTransaction(ctx.pool, async (client) => {
    await client.query("ALTER TABLE audit_log DISABLE TRIGGER USER");
    await client.query(sql, values);
    await client.query("ALTER TABLE audit_log ENABLE TRIGGER USER");
  });
}

describe("a clean database", () => {
  it("passes both tests and counts what it checked", async () => {
    const report = await check();
    expect(report).toMatchObject({
      ok: true,
      // 1 enrolment, 3 reports, 3 AI outputs, 1 checkpoint record.
      chain: { ok: true, entries: 8, broken_seq: null, reason: null },
      checkpoints: { ok: true, checked: 1, bad_seq: null },
      reports: { ok: true, checked: 3, failed: 0, failures: [] },
    });
  });

  it("runs as the API's restricted role, read-only", async () => {
    const before = await readAuditHead(ctx.pool);
    await check();
    expect(await readAuditHead(ctx.pool)).toEqual(before);
  });
});

describe("test 2: a changed report column fails", () => {
  it("flags a changed polling unit and shows the signed value beside the stored one", async () => {
    await edit("UPDATE reports SET pu_id = 'SIM-00130' WHERE report_id = $1", [
      reportId,
    ]);
    const report = await check();
    expect(report.ok).toBe(false);
    expect(report.chain.ok).toBe(true); // the log itself is untouched
    expect(report.reports).toMatchObject({ ok: false, checked: 3, failed: 1 });
    const entries = await readAuditEntries(ctx.pool, 1, 100);
    const original = entries.find(
      (entry) =>
        entry.event_type === "report.received" && entry.subject_id === reportId,
    );
    expect(report.reports.failures).toEqual([
      {
        kind: "report",
        report_id: reportId,
        audit_seq: original?.seq,
        test: "column_changed",
        field: "pu_id",
        signed: "SIM-00129",
        stored: "SIM-00130",
      },
    ]);

    // Restore the row, and the check passes again.
    await edit("UPDATE reports SET pu_id = 'SIM-00129' WHERE report_id = $1", [
      reportId,
    ]);
    expect((await check()).ok).toBe(true);
  });

  it("flags changed text, and the result holds fingerprints, never the text", async () => {
    await edit(
      "UPDATE reports SET text = 'Qwertyuiop-marker: nothing happened.' WHERE report_id = $1",
      [reportId],
    );
    const report = await check();
    expect(report.reports.failures).toMatchObject([
      { report_id: reportId, test: "column_changed", field: "text" },
    ]);
    const failure = report.reports.failures[0];
    expect(failure?.signed).toMatch(
      /^text [0-9A-F]{4} [0-9A-F]{4} [0-9A-F]{4}$/,
    );
    expect(failure?.stored).toMatch(
      /^text [0-9A-F]{4} [0-9A-F]{4} [0-9A-F]{4}$/,
    );
    expect(failure?.signed).not.toBe(failure?.stored);
    const text = JSON.stringify(report);
    expect(text).not.toContain("Zanzibar");
    expect(text).not.toContain("Qwertyuiop");
  });

  it("flags each mirrored column", async () => {
    const cases: [string, string][] = [
      [
        "captured_at",
        "UPDATE reports SET captured_at = captured_at - interval '1 hour'",
      ],
      ["language_hint", "UPDATE reports SET language_hint = 'yo'"],
      ["input_mode", "UPDATE reports SET input_mode = 'voice'"],
      [
        "audio_sha256",
        `UPDATE reports SET audio_sha256 = '${"ab".repeat(32)}', audio_mime = 'audio/webm'`,
      ],
    ];
    for (const [field, sql] of cases) {
      const before = await ctx.pool.query<Record<string, unknown>>(
        "SELECT * FROM reports WHERE report_id = $1",
        [reportId],
      );
      await edit(`${sql} WHERE report_id = $1`, [reportId]);
      const report = await check();
      expect(report.reports.failed).toBe(1);
      expect(
        report.reports.failures.some(
          (failure) =>
            failure.test === "column_changed" && failure.field === field,
        ),
      ).toBe(true);
      const row = before.rows[0] ?? {};
      await edit(
        `UPDATE reports SET captured_at = $2, language_hint = $3, input_mode = $4,
                audio_sha256 = $5, audio_mime = $6 WHERE report_id = $1`,
        [
          reportId,
          row["captured_at"],
          row["language_hint"],
          row["input_mode"],
          row["audio_sha256"],
          row["audio_mime"],
        ],
      );
      expect((await check()).ok).toBe(true);
    }
  });

  it("flags a backdated report", async () => {
    await edit(
      "UPDATE reports SET received_at = received_at - interval '3 hours' WHERE report_id = $1",
      [reportId],
    );
    const report = await check();
    expect(report.reports.failures).toMatchObject([
      { report_id: reportId, test: "received_at_changed" },
    ]);
  });

  it("flags a rewritten payload, even when the editor fixes the hash column and the mirror columns", async () => {
    const row = await ctx.pool.query<{ payload_canonical: string }>(
      "SELECT payload_canonical FROM reports WHERE report_id = $1",
      [reportId],
    );
    const forged = (row.rows[0]?.payload_canonical ?? "").replace(
      "SIM-00129",
      "SIM-00130",
    );
    await edit(
      "UPDATE reports SET pu_id = 'SIM-00130', payload_canonical = $2, payload_sha256 = $3 WHERE report_id = $1",
      [reportId, forged, createHash("sha256").update(forged).digest("hex")],
    );
    const report = await check();
    const tests = report.reports.failures.map((failure) => failure.test).sort();
    // The log holds the original hash, and the observer's key never signed the new payload.
    expect(tests).toEqual([
      "payload_changed",
      "signature_invalid",
      "stored_hash_changed",
    ]);
    expect(report.reports.failed).toBe(1);
  });

  it("flags a signature swapped for another device's", async () => {
    const stranger = makeDevice();
    const row = await ctx.pool.query<{ payload_canonical: string }>(
      "SELECT payload_canonical FROM reports WHERE report_id = $1",
      [reportId],
    );
    await edit("UPDATE reports SET signature = $2 WHERE report_id = $1", [
      reportId,
      stranger.sign(JSON.parse(row.rows[0]?.payload_canonical ?? "{}")),
    ]);
    const tests = (await check()).reports.failures.map((f) => f.test).sort();
    expect(tests).toEqual(["signature_changed", "signature_invalid"]);
  });

  it("flags a report, a device and an AI output written behind the API", async () => {
    const ghost = makeDevice();
    await edit("INSERT INTO devices (device_id, public_key) VALUES ($1, $2)", [
      ghost.deviceId,
      ghost.spki,
    ]);
    const payload = typedPayload({ device_id: ghost.deviceId });
    const canonical = canonicalJson(payload);
    await edit(
      `INSERT INTO reports (report_id, device_id, pu_id, captured_at, input_mode, language_hint,
                            text, payload_canonical, payload_sha256, signature)
       VALUES ($1, $2, $3, $4, 'text', 'en', $5, $6, $7, $8)`,
      [
        payload.report_id,
        ghost.deviceId,
        payload.pu_id,
        payload.captured_at,
        payload.text,
        canonical,
        createHash("sha256").update(canonical).digest("hex"),
        ghost.sign(payload),
      ],
    );
    const report = await check();
    // A valid signature is not enough: the log never saw this report arrive.
    expect(report.reports.failures).toEqual([
      expect.objectContaining({
        report_id: payload.report_id,
        test: "no_log_entry",
        audit_seq: null,
      }),
    ]);
  });

  it("flags a changed AI output and a removed one", async () => {
    await edit("UPDATE ai_outputs SET severity = 0 WHERE report_id = $1", [
      reportId,
    ]);
    expect((await check()).reports.failures).toMatchObject([
      { kind: "ai_output", report_id: reportId, test: "ai_output_changed" },
    ]);
    await edit("DELETE FROM ai_outputs WHERE report_id = $1", [reportId]);
    expect((await check()).reports.failures).toMatchObject([
      { kind: "log_entry", report_id: reportId, test: "ai_output_missing" },
    ]);
  });

  it("flags a report row that is gone while its log entry stays", async () => {
    await edit("DELETE FROM ai_outputs WHERE report_id = $1", [reportId]);
    await edit("DELETE FROM jobs WHERE report_id = $1", [reportId]);
    await edit("DELETE FROM receipts WHERE report_id = $1", [reportId]);
    await edit("DELETE FROM reports WHERE report_id = $1", [reportId]);
    const report = await check();
    expect(report.reports.checked).toBe(2);
    expect(
      report.reports.failures.map((failure) => failure.test).sort(),
    ).toEqual(["ai_output_missing", "report_missing"]);
    expect(report.reports.failed).toBe(1);
  });
});

describe("test 1: a broken chain names the first broken seq", () => {
  it("names the entry an owner edited, and reads the rest of the log all the same", async () => {
    await editLog(
      "UPDATE audit_log SET payload = jsonb_set(payload, '{received_at}', $2::jsonb) WHERE seq = $1",
      [3, JSON.stringify("2026-11-01T00:00:00.000Z")],
    );
    const report = await check();
    expect(report.chain).toEqual({
      ok: false,
      entries: 8,
      broken_seq: 3,
      reason: "entry_hash_mismatch",
    });
  });

  it("names the gap when an entry is removed", async () => {
    await editLog("DELETE FROM audit_log WHERE seq = $1", [6]);
    const report = await check();
    expect(report.chain).toMatchObject({
      ok: false,
      entries: 7,
      broken_seq: 6,
      reason: "seq_gap",
    });
  });

  it("catches a log rewritten with a valid chain: the checkpoint no longer matches", async () => {
    // The owner rewrites the entry the checkpoint covers and recomputes every
    // hash after it, so test 1 passes. Only the checkpoint, signed earlier,
    // remembers the old head.
    const entries = await readAuditEntries(ctx.pool, 1, 100);
    const head = entries[entries.length - 1]!;
    const covered = entries[entries.length - 2]!;
    const rewritten = { ...covered, payload: { ...covered.payload, x: 1 } };
    rewritten.entry_hash = await auditEntryHash(rewritten.prev_hash, rewritten);
    const next = { ...head, prev_hash: rewritten.entry_hash };
    next.entry_hash = await auditEntryHash(next.prev_hash, next);
    for (const entry of [rewritten, next]) {
      await editLog(
        "UPDATE audit_log SET payload = $2, prev_hash = $3, entry_hash = $4 WHERE seq = $1",
        [
          entry.seq,
          JSON.stringify(entry.payload),
          entry.prev_hash,
          entry.entry_hash,
        ],
      );
    }
    const report = await check();
    expect(report.chain.ok).toBe(true);
    expect(report.checkpoints).toEqual({
      ok: false,
      checked: 1,
      bad_seq: covered.seq,
    });
    expect(report.ok).toBe(false);
  });
});

describe("S4.6: on demand, from the dashboard", () => {
  const coordinatorPost = async (path: string) => {
    const session = await openSession(ctx.pool, "coordinator");
    return request(ctx.app)
      .post(path)
      .set("Cookie", session.cookie)
      .set("Origin", TEST_ORIGIN)
      .set(CSRF_HEADER, session.csrf);
  };

  it("reports no check until one has run, then the result, the checkpoint and recent entries", async () => {
    const fresh = createTestContext();
    try {
      const before = integrityStatusSchema.parse(
        (await dash(fresh.app).get("/v1/integrity").expect(200)).body,
      );
      expect(before.last).toBeNull();
      expect(before.checkpoint?.checkpoint.seq).toBe(7);
      expect(before.checkpoint_count).toBe(1);
      expect(before.recent_entries[0]?.event_type).toBe("checkpoint.signed");
      expect(before.recent_entries).toHaveLength(8);

      const res = await dash(fresh.app).post("/v1/integrity/check").expect(200);
      expect(res.headers["cache-control"]).toBe("no-store");
      const after = integrityStatusSchema.parse(res.body);
      expect(after.last).toMatchObject({ ok: true, chain: { entries: 8 } });
    } finally {
      await fresh.close();
    }
  });

  it("a coordinator may run it; a stranger may not read or run it", async () => {
    await request(ctx.app).get("/v1/integrity").expect(401);
    await request(ctx.app).post("/v1/integrity/check").expect(401);
    expect((await coordinatorPost("/v1/integrity/check")).status).toBe(200);
    // Without the CSRF token the run is refused.
    const session = await openSession(ctx.pool, "coordinator");
    await request(ctx.app)
      .post("/v1/integrity/check")
      .set("Cookie", session.cookie)
      .set("Origin", TEST_ORIGIN)
      .expect(403);
  });

  it("flags the edited report, logs the failed check once, and passes again after the restore", async () => {
    const fresh = createTestContext();
    try {
      await edit(
        "UPDATE reports SET pu_id = 'SIM-00130' WHERE report_id = $1",
        [reportId],
      );
      const failed = integrityStatusSchema.parse(
        (await dash(fresh.app).post("/v1/integrity/check").expect(200)).body,
      );
      expect(failed.last?.ok).toBe(false);
      expect(failed.last?.reports.failures[0]).toMatchObject({
        report_id: reportId,
        test: "column_changed",
        field: "pu_id",
        signed: "SIM-00129",
        stored: "SIM-00130",
      });
      const logged = failed.recent_entries[0];
      expect(logged).toMatchObject({
        event_type: "tamper_check.failed",
        subject_id: reportId,
        payload: {
          chain_ok: true,
          broken_seq: null,
          checkpoints_ok: true,
          failed_reports: 1,
        },
      });

      // The same finding again writes no second entry.
      const again = integrityStatusSchema.parse(
        (await dash(fresh.app).post("/v1/integrity/check").expect(200)).body,
      );
      expect(again.recent_entries[0]?.seq).toBe(logged?.seq);

      await edit(
        "UPDATE reports SET pu_id = 'SIM-00129' WHERE report_id = $1",
        [reportId],
      );
      const restored = integrityStatusSchema.parse(
        (await dash(fresh.app).post("/v1/integrity/check").expect(200)).body,
      );
      expect(restored.last).toMatchObject({
        ok: true,
        chain: { ok: true, entries: 9 },
        reports: { ok: true, failed: 0 },
      });
    } finally {
      await fresh.close();
    }
  });

  it("the check's log line carries counts and no report text or id", async () => {
    ctx.logLines.length = 0;
    await edit("UPDATE reports SET text = 'Changed.' WHERE report_id = $1", [
      reportId,
    ]);
    await ctx.integrity.run();
    const lines = ctx.logLines.join("\n");
    expect(lines).toContain('"event":"tamper_check"');
    expect(lines).toContain('"failed":1');
    expect(lines).not.toContain("Zanzibar");
    expect(lines).not.toContain(reportId);
  });
});
