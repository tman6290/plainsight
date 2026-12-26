import type { Pool, PoolClient } from "pg";
import {
  MAX_TAMPER_FAILURES_LISTED,
  reportPayloadV1Schema,
  sha256Hex,
  shortFingerprint,
  toBase64Url,
  utf8Bytes,
  verifyCanonicalSignature,
  verifyChain,
  verifySigned,
  ZERO_HASH,
  type AuditEntry,
  type TamperFailure,
  type TamperReport,
  type TamperTest,
} from "@plainsight/shared";
import type { Logger } from "../log.js";
import {
  AI_OUTPUT_HASHED_COLUMNS,
  aiOutputSha256,
  appendAudit,
  inTransaction,
  readAuditEntriesAfter,
  readDeviceNamer,
  signatureSha256,
  type AiOutputHashedRow,
} from "./audit.js";
import { listCheckpoints } from "./checkpoints.js";
import { REVIEW_COLUMNS, reviewSha256, type ReviewRow } from "./reviews.js";
import { listServerKeys } from "./serverKey.js";

// The tamper check (docs/ARCHITECTURE.md section 3.2, S4.6).
//
// Test 1, the chain: recompute each entry hash from the first entry and name
// the first broken seq. Each stored checkpoint must match the log and carry a
// valid server signature.
//
// Test 2, the reports: for each stored report, recompute the hash of its
// stored canonical payload and compare it with its report.received entry;
// verify the device signature; compare each column that mirrors a payload
// field with the payload. The check also walks the other way, from the log to
// the tables, so a removed row shows.
//
// Reviews: each stored review must still have the hash its entry recorded,
// each review needs an entry, and each entry needs its review.
//
// The check detects. It prevents nothing, and it accuses no one: a finding
// says which record differs and how, and a person decides what it means.

const PAGE = 2000;

interface ReportRow {
  report_id: string;
  device_id: string;
  pu_id: string;
  captured_at: Date;
  received_at: Date;
  input_mode: string;
  language_hint: string | null;
  text: string | null;
  audio_sha256: string | null;
  audio_mime: string | null;
  payload_canonical: string;
  payload_sha256: string;
  signature: string;
  public_key: Buffer | null;
}

/** Report text never enters a result: a fingerprint stands in for it. */
async function textFingerprint(text: string | null): Promise<string> {
  if (text === null) return "(none)";
  return `text ${shortFingerprint(await sha256Hex(utf8Bytes(text)))}`;
}

export async function runTamperCheck(
  pool: Pool,
  now: () => Date = () => new Date(),
): Promise<TamperReport> {
  const started = Date.now();
  const client = await pool.connect();
  try {
    // One snapshot for the whole check: a report that arrives while the check
    // runs is either wholly in it, with its entry, or wholly out.
    await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    const report = await check(client);
    await client.query("COMMIT");
    return {
      ...report,
      checked_at: now().toISOString(),
      duration_ms: Date.now() - started,
    };
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

async function check(
  client: PoolClient,
): Promise<Omit<TamperReport, "checked_at" | "duration_ms">> {
  // --- Test 1: the chain ---
  const received = new Map<string, AuditEntry>();
  const attached = new Map<string, AuditEntry>();
  const enrolled = new Set<string>();
  /** Review entries, by review id. */
  const reviewed = new Map<number, AuditEntry>();
  const hashAt = new Map<number, string>();
  let entries = 0;
  let chain: TamperReport["chain"] = {
    ok: true,
    entries: 0,
    broken_seq: null,
    reason: null,
  };
  let nextSeq = 1;
  let prevHash = ZERO_HASH;
  let lastSeq = 0;
  for (;;) {
    // By position, not by count: a removed entry must not end the walk early.
    const page = await readAuditEntriesAfter(client, lastSeq, PAGE);
    if (page.length === 0) break;
    lastSeq = page[page.length - 1]?.seq ?? lastSeq;
    entries += page.length;
    for (const entry of page) {
      hashAt.set(entry.seq, entry.entry_hash);
      // The first entry for a subject is the original record.
      if (entry.event_type === "report.received") {
        if (!received.has(entry.subject_id))
          received.set(entry.subject_id, entry);
      } else if (entry.event_type === "ai.output_attached") {
        if (!attached.has(entry.subject_id))
          attached.set(entry.subject_id, entry);
      } else if (entry.event_type === "device.enrolled") {
        enrolled.add(entry.subject_id);
      } else if (entry.event_type.startsWith("review.")) {
        const reviewId = entry.payload["review_id"];
        if (typeof reviewId === "number" && !reviewed.has(reviewId))
          reviewed.set(reviewId, entry);
      }
    }
    if (chain.ok) {
      const result = await verifyChain(page, nextSeq, prevHash);
      if (result.ok) {
        nextSeq += page.length;
        prevHash = result.head_hash;
      } else {
        chain = {
          ok: false,
          entries: 0,
          broken_seq: result.broken_seq,
          reason: result.reason,
        };
      }
    }
    if (page.length < PAGE) break;
  }
  chain.entries = entries;

  // --- Checkpoints against the log and the server key ---
  const keys = await listServerKeys(client);
  const stored = await listCheckpoints(client, 100_000);
  let badCheckpoint: number | null = null;
  for (const item of stored.reverse()) {
    const matchesLog =
      hashAt.get(item.checkpoint.seq) === item.checkpoint.head_hash;
    const signed = await verifySigned(
      item.checkpoint,
      item.server_key_id,
      item.signature,
      keys,
    );
    if (!matchesLog || !signed) {
      badCheckpoint = item.checkpoint.seq;
      break;
    }
  }

  // --- Test 2: the reports ---
  const failures: TamperFailure[] = [];
  const failedReports = new Set<string>();
  const fail = (
    kind: TamperFailure["kind"],
    reportId: string,
    test: TamperTest,
    auditSeq: number | null,
    detail: {
      field?: string;
      signed?: string | null;
      stored?: string | null;
    } = {},
  ): void => {
    failedReports.add(reportId);
    if (failures.length < MAX_TAMPER_FAILURES_LISTED)
      failures.push({
        kind,
        report_id: reportId,
        audit_seq: auditSeq,
        test,
        field: detail.field ?? null,
        signed: detail.signed ?? null,
        stored: detail.stored ?? null,
      });
  };

  // The log names a device by a keyed hash. An entry from before migration 010
  // holds the plain id, and stays valid. Without the key, no hash matches.
  const deviceName = await readDeviceNamer(client);
  const isEnrolled = (deviceId: string): boolean =>
    enrolled.has(deviceId) ||
    (deviceName !== null && enrolled.has(deviceName(deviceId)));

  const seenReports = new Set<string>();
  let checked = 0;
  let after = "00000000-0000-0000-0000-000000000000";
  for (;;) {
    const page = await client.query<ReportRow>(
      `SELECT r.report_id, r.device_id, r.pu_id, r.captured_at, r.received_at, r.input_mode,
              r.language_hint, r.text, r.audio_sha256, r.audio_mime, r.payload_canonical,
              r.payload_sha256, r.signature, d.public_key
         FROM reports r LEFT JOIN devices d ON d.device_id = r.device_id
        WHERE r.report_id > $1 ORDER BY r.report_id LIMIT $2`,
      [after, PAGE],
    );
    for (const row of page.rows) {
      checked += 1;
      seenReports.add(row.report_id);
      await checkReport(row, received.get(row.report_id), isEnrolled, fail);
    }
    const last = page.rows[page.rows.length - 1];
    if (!last || page.rows.length < PAGE) break;
    after = last.report_id;
  }
  for (const [reportId, entry] of received) {
    if (!seenReports.has(reportId))
      fail("log_entry", reportId, "report_missing", entry.seq);
  }

  // --- AI outputs against their entries ---
  const outputs = await client.query<AiOutputHashedRow>(
    `SELECT ${AI_OUTPUT_HASHED_COLUMNS} FROM ai_outputs ORDER BY report_id`,
  );
  const seenOutputs = new Set<string>();
  for (const row of outputs.rows) {
    seenOutputs.add(row.report_id);
    const entry = attached.get(row.report_id);
    if (!entry) {
      fail("ai_output", row.report_id, "ai_output_no_log_entry", null);
      continue;
    }
    const hash = await aiOutputSha256(row);
    const logged = entry.payload["output_sha256"];
    if (hash !== logged)
      fail("ai_output", row.report_id, "ai_output_changed", entry.seq, {
        signed: typeof logged === "string" ? shortFingerprint(logged) : null,
        stored: shortFingerprint(hash),
      });
  }
  for (const [reportId, entry] of attached) {
    if (!seenOutputs.has(reportId))
      fail("log_entry", reportId, "ai_output_missing", entry.seq);
  }

  // --- Reviews against their entries ---
  const reviews = await client.query<ReviewRow>(
    `SELECT ${REVIEW_COLUMNS} FROM reviews ORDER BY review_id`,
  );
  const seenReviews = new Set<number>();
  for (const row of reviews.rows) {
    const reviewId = Number(row.review_id);
    seenReviews.add(reviewId);
    const entry = reviewed.get(reviewId);
    if (!entry || entry.subject_id !== row.report_id) {
      fail("review", row.report_id, "review_no_log_entry", null, {
        field: `review ${String(reviewId)}`,
      });
      continue;
    }
    const hash = await reviewSha256(row);
    const logged = entry.payload["review_sha256"];
    if (hash !== logged)
      fail("review", row.report_id, "review_changed", entry.seq, {
        field: `review ${String(reviewId)}`,
        signed: typeof logged === "string" ? shortFingerprint(logged) : null,
        stored: shortFingerprint(hash),
      });
  }
  for (const [reviewId, entry] of reviewed) {
    if (!seenReviews.has(reviewId))
      fail("log_entry", entry.subject_id, "review_missing", entry.seq, {
        field: `review ${String(reviewId)}`,
      });
  }

  const checkpointsOk = badCheckpoint === null;
  const reportsOk = failedReports.size === 0;
  return {
    ok: chain.ok && checkpointsOk && reportsOk,
    chain,
    checkpoints: {
      ok: checkpointsOk,
      checked: stored.length,
      bad_seq: badCheckpoint,
    },
    reports: {
      ok: reportsOk,
      checked,
      failed: failedReports.size,
      failures,
    },
  };
}

async function checkReport(
  row: ReportRow,
  entry: AuditEntry | undefined,
  isEnrolled: (deviceId: string) => boolean,
  fail: (
    kind: TamperFailure["kind"],
    reportId: string,
    test: TamperTest,
    auditSeq: number | null,
    detail?: { field?: string; signed?: string | null; stored?: string | null },
  ) => void,
): Promise<void> {
  const id = row.report_id;
  if (!entry) {
    fail("report", id, "no_log_entry", null);
    return;
  }
  const seq = entry.seq;
  const loggedHash = entry.payload["payload_sha256"];
  const loggedReceivedAt = entry.payload["received_at"];

  // The stored canonical payload must still have the hash the log recorded.
  const storedHash = await sha256Hex(utf8Bytes(row.payload_canonical));
  if (storedHash !== loggedHash)
    fail("report", id, "payload_changed", seq, {
      signed:
        typeof loggedHash === "string" ? shortFingerprint(loggedHash) : null,
      stored: shortFingerprint(storedHash),
    });
  if (row.payload_sha256 !== loggedHash)
    fail("report", id, "stored_hash_changed", seq, {
      signed:
        typeof loggedHash === "string" ? shortFingerprint(loggedHash) : null,
      stored: shortFingerprint(row.payload_sha256),
    });
  // An entry from before 26 Dec 2026 holds the signature, not its hash.
  const signatureMatches =
    "signature_sha256" in entry.payload
      ? entry.payload["signature_sha256"] ===
        (await signatureSha256(row.signature))
      : entry.payload["signature"] === row.signature;
  if (!signatureMatches) fail("report", id, "signature_changed", seq);
  if (
    typeof loggedReceivedAt !== "string" ||
    row.received_at.toISOString() !== loggedReceivedAt
  )
    fail("report", id, "received_at_changed", seq, {
      field: "received_at",
      signed: typeof loggedReceivedAt === "string" ? loggedReceivedAt : null,
      stored: row.received_at.toISOString(),
    });

  // The device: its key must hash to its id, the log must hold its
  // enrolment, and the key must verify the stored payload.
  if (!row.public_key) {
    fail("report", id, "signature_invalid", seq);
  } else {
    const spki = new Uint8Array(row.public_key);
    if ((await sha256Hex(spki)) !== row.device_id)
      fail("report", id, "device_key_changed", seq);
    else if (
      !(await verifyCanonicalSignature(
        toBase64Url(spki),
        row.payload_canonical,
        row.signature,
      ))
    )
      fail("report", id, "signature_invalid", seq);
  }
  if (!isEnrolled(row.device_id)) fail("report", id, "device_not_in_log", seq);

  // Each column that mirrors a payload field must equal that field.
  let json: unknown;
  try {
    json = JSON.parse(row.payload_canonical);
  } catch {
    json = undefined;
  }
  const parsed = reportPayloadV1Schema.safeParse(json);
  if (!parsed.success) {
    fail("report", id, "payload_unreadable", seq);
    return;
  }
  const payload = parsed.data;
  const column = (
    field: string,
    signed: string | null,
    stored: string | null,
  ) => {
    if (signed !== stored)
      fail("report", id, "column_changed", seq, { field, signed, stored });
  };
  column("report_id", payload.report_id, row.report_id);
  column("device_id", payload.device_id, row.device_id);
  column("pu_id", payload.pu_id, row.pu_id);
  column(
    "captured_at",
    new Date(payload.captured_at).toISOString(),
    row.captured_at.toISOString(),
  );
  column("input_mode", payload.input_mode, row.input_mode);
  column("language_hint", payload.language_hint, row.language_hint);
  column("audio_sha256", payload.audio_sha256, row.audio_sha256);
  column("audio_mime", payload.audio_mime, row.audio_mime);
  if (payload.text !== row.text)
    fail("report", id, "column_changed", seq, {
      field: "text",
      signed: await textFingerprint(payload.text),
      stored: await textFingerprint(row.text),
    });
}

// --- The service: last result, schedule, on demand ---

export interface IntegrityService {
  /** The last result. Null until the first check has run. */
  last(): TamperReport | null;
  /** Runs a check now. Calls that overlap share one run. */
  run(): Promise<TamperReport>;
}

export function createIntegrityService(deps: {
  pool: Pool;
  logger: Logger;
  now?: () => Date;
}): IntegrityService {
  const { pool, logger } = deps;
  let last: TamperReport | null = null;
  let running: Promise<TamperReport> | null = null;

  /** What failed, as one string, so a repeat of the same finding logs once. */
  const signature = (report: TamperReport): string =>
    JSON.stringify([
      report.chain.broken_seq,
      report.checkpoints.bad_seq,
      report.reports.failures.map((f) => [f.report_id, f.test, f.field]),
    ]);

  async function runOnce(): Promise<TamperReport> {
    const report = await runTamperCheck(pool, deps.now);
    const previous = last;
    last = report;
    // Counts and timings only (S5.6).
    logger.info("tamper_check", {
      ok: report.ok,
      entries: report.chain.entries,
      reports: report.reports.checked,
      failed: report.reports.failed,
      ms: report.duration_ms,
    });
    const isNewFinding =
      !report.ok &&
      (previous === null ||
        previous.ok ||
        signature(previous) !== signature(report));
    if (isNewFinding) {
      // The log records that a check failed: ids and counts, no text.
      await inTransaction(pool, (client) =>
        appendAudit(client, {
          eventType: "tamper_check.failed",
          subjectId: report.reports.failures[0]?.report_id ?? "log",
          payload: {
            chain_ok: report.chain.ok,
            broken_seq: report.chain.broken_seq,
            checkpoints_ok: report.checkpoints.ok,
            failed_reports: report.reports.failed,
          },
        }),
      );
    }
    return report;
  }

  return {
    last: () => last,
    run() {
      running ??= runOnce().finally(() => {
        running = null;
      });
      return running;
    },
  };
}
