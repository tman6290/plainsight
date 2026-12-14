import type { Pool, PoolClient } from "pg";
import {
  auditEntryHash,
  auditPayloadSchema,
  canonicalSha256Hex,
  ZERO_HASH,
  type AuditEntry,
  type AuditEventType,
  type AuditPayload,
} from "@plainsight/shared";

// The hash-chained audit log (docs/ARCHITECTURE.md, section 3.2). An entry is
// written inside the transaction that makes the change it records, so both
// commit or neither does (S4.4). Payloads hold ids, hashes, times and flags:
// no report text and nothing that names a person (S4.9).

/** One lock for the head of the chain. Any 64-bit number nothing else uses. */
const AUDIT_LOCK_KEY = 2_026_120_501;

type Queryable = Pick<Pool | PoolClient, "query">;

interface AuditRow {
  seq: string;
  prev_hash: string;
  entry_hash: string;
  event_type: string;
  subject_id: string;
  payload: AuditPayload;
  created_at: Date;
}

const COLUMNS =
  "seq, prev_hash, entry_hash, event_type, subject_id, payload, created_at";

const toEntry = (row: AuditRow): AuditEntry => ({
  seq: Number(row.seq),
  prev_hash: row.prev_hash,
  entry_hash: row.entry_hash,
  event_type: row.event_type,
  subject_id: row.subject_id,
  payload: row.payload,
  created_at: row.created_at.toISOString(),
});

/**
 * Holds the head of the chain until the caller's transaction ends. A second
 * call in the same transaction is free.
 */
export async function lockAuditHead(client: PoolClient): Promise<void> {
  await client.query("SELECT pg_advisory_xact_lock($1)", [AUDIT_LOCK_KEY]);
}

export interface AuditEvent {
  eventType: AuditEventType;
  subjectId: string;
  payload: AuditPayload;
}

/**
 * Appends one entry. Call it inside an open transaction on `client`: the lock
 * lasts until that transaction ends, so a second writer waits, then reads the
 * new head. The database refuses an entry that does not extend the head.
 */
export async function appendAudit(
  client: PoolClient,
  event: AuditEvent,
  now: () => Date = () => new Date(),
): Promise<AuditEntry> {
  const payload = auditPayloadSchema.parse(event.payload);
  await lockAuditHead(client);
  const head = await client.query<{ seq: string; entry_hash: string }>(
    "SELECT seq, entry_hash FROM audit_log ORDER BY seq DESC LIMIT 1",
  );
  const last = head.rows[0];
  const body = {
    seq: last ? Number(last.seq) + 1 : 1,
    event_type: event.eventType,
    subject_id: event.subjectId,
    payload,
    // Milliseconds, as the column stores them.
    created_at: now().toISOString(),
  };
  const prev_hash = last ? last.entry_hash : ZERO_HASH;
  const entry_hash = await auditEntryHash(prev_hash, body);
  await client.query(
    `INSERT INTO audit_log (${COLUMNS}) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [
      body.seq,
      prev_hash,
      entry_hash,
      body.event_type,
      body.subject_id,
      JSON.stringify(payload),
      body.created_at,
    ],
  );
  return { ...body, prev_hash, entry_hash };
}

/** Entries `from` to `to`, both included, in order. */
export async function readAuditEntries(
  db: Queryable,
  from: number,
  to: number,
): Promise<AuditEntry[]> {
  const rows = await db.query<AuditRow>(
    `SELECT ${COLUMNS} FROM audit_log WHERE seq BETWEEN $1 AND $2 ORDER BY seq`,
    [from, to],
  );
  return rows.rows.map(toEntry);
}

/** Up to `limit` entries after position `afterSeq`, in order. */
export async function readAuditEntriesAfter(
  db: Queryable,
  afterSeq: number,
  limit: number,
): Promise<AuditEntry[]> {
  const rows = await db.query<AuditRow>(
    `SELECT ${COLUMNS} FROM audit_log WHERE seq > $1 ORDER BY seq LIMIT $2`,
    [afterSeq, limit],
  );
  return rows.rows.map(toEntry);
}

export async function readAuditHead(db: Queryable): Promise<AuditEntry | null> {
  const rows = await db.query<AuditRow>(
    `SELECT ${COLUMNS} FROM audit_log ORDER BY seq DESC LIMIT 1`,
  );
  const row = rows.rows[0];
  return row ? toEntry(row) : null;
}

/** The newest entries first, for the dashboard. */
export async function readRecentAuditEntries(
  db: Queryable,
  limit: number,
): Promise<AuditEntry[]> {
  const rows = await db.query<AuditRow>(
    `SELECT ${COLUMNS} FROM audit_log ORDER BY seq DESC LIMIT $1`,
    [limit],
  );
  return rows.rows.map(toEntry);
}

/** Runs `work` in a transaction of its own. */
export async function inTransaction<T>(
  pool: Pool,
  work: (client: PoolClient) => Promise<T>,
): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await work(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

// --- What each event records ---

/** The columns of an AI output that its audit entry vouches for. */
export const AI_OUTPUT_HASHED_COLUMNS = `report_id, transcript_text, transcript_language,
  transcript_model_id, transcript_model_version, translation_text, translation_model_id,
  translation_model_version, category, severity, confidence, reason, triage_model_id,
  triage_model_version, abstained`;

export interface AiOutputHashedRow {
  report_id: string;
  transcript_text: string | null;
  transcript_language: string | null;
  transcript_model_id: string | null;
  transcript_model_version: string | null;
  translation_text: string | null;
  translation_model_id: string | null;
  translation_model_version: string | null;
  category: string | null;
  severity: number | null;
  /** As the database returns it: a 4-byte float read back as text. */
  confidence: number;
  reason: string;
  triage_model_id: string;
  triage_model_version: string;
  abstained: boolean;
}

/**
 * SHA-256 over the canonical JSON of a stored AI output, read back from the
 * database. The audit entry holds this hash and none of the text.
 */
export function aiOutputSha256(row: AiOutputHashedRow): Promise<string> {
  return canonicalSha256Hex({
    report_id: row.report_id,
    transcript_text: row.transcript_text,
    transcript_language: row.transcript_language,
    transcript_model_id: row.transcript_model_id,
    transcript_model_version: row.transcript_model_version,
    translation_text: row.translation_text,
    translation_model_id: row.translation_model_id,
    translation_model_version: row.translation_model_version,
    category: row.category,
    severity: row.severity,
    confidence: row.confidence,
    reason: row.reason,
    triage_model_id: row.triage_model_id,
    triage_model_version: row.triage_model_version,
    abstained: row.abstained,
  });
}

export const auditEvents = {
  deviceEnrolled: (deviceId: string, enrolledAt: Date): AuditEvent => ({
    eventType: "device.enrolled",
    subjectId: deviceId,
    payload: { enrolled_at: enrolledAt.toISOString() },
  }),
  /** `revokedBy` is the coordinator's row id, never a username. */
  deviceRevoked: (
    deviceId: string,
    revokedAt: Date,
    revokedBy: string,
  ): AuditEvent => ({
    eventType: "device.revoked",
    subjectId: deviceId,
    payload: {
      revoked_at: revokedAt.toISOString(),
      revoked_by: Number(revokedBy),
    },
  }),
  /**
   * No device id here: the public log must not link a report to a device.
   * The signature is checked against the device key in the reports table.
   */
  reportReceived: (
    reportId: string,
    payloadSha256: string,
    signature: string,
    receivedAt: string,
  ): AuditEvent => ({
    eventType: "report.received",
    subjectId: reportId,
    payload: {
      payload_sha256: payloadSha256,
      signature,
      received_at: receivedAt,
    },
  }),
  aiOutputAttached: (
    reportId: string,
    outputSha256: string,
    attachedAt: Date,
  ): AuditEvent => ({
    eventType: "ai.output_attached",
    subjectId: reportId,
    payload: {
      output_sha256: outputSha256,
      attached_at: attachedAt.toISOString(),
    },
  }),
};

// --- Backfill ---

export interface BackfillResult {
  devices: number;
  revocations: number;
  reports: number;
  ai_outputs: number;
}

/**
 * Writes entries for rows that existed before the log did, in time order,
 * each marked `backfilled: true`. An entry's `created_at` is the time of the
 * backfill; the payload holds the time of the event. Run it once, by hand,
 * right after migration 005: a row that lacks an entry later is a finding for
 * the tamper check, never something to paper over.
 */
export async function backfillAudit(pool: Pool): Promise<BackfillResult> {
  return inTransaction(pool, async (client) => {
    const result: BackfillResult = {
      devices: 0,
      revocations: 0,
      reports: 0,
      ai_outputs: 0,
    };
    interface Pending {
      at: Date;
      order: number;
      kind: keyof BackfillResult;
      event: AuditEvent;
    }
    const pending: Pending[] = [];
    // $1 is the event type. The column name is a constant from this file.
    const missing = (column: "device_id" | "report_id::text") =>
      `NOT EXISTS (SELECT 1 FROM audit_log a
                    WHERE a.event_type = $1 AND a.subject_id = t.${column})`;
    const type = (eventType: AuditEventType) => [eventType];

    const devices = await client.query<{
      device_id: string;
      enrolled_at: Date;
    }>(
      `SELECT device_id, enrolled_at FROM devices t WHERE ${missing("device_id")}`,
      type("device.enrolled"),
    );
    for (const row of devices.rows)
      pending.push({
        at: row.enrolled_at,
        order: 0,
        kind: "devices",
        event: auditEvents.deviceEnrolled(row.device_id, row.enrolled_at),
      });

    const revoked = await client.query<{
      device_id: string;
      revoked_at: Date;
      revoked_by: string;
    }>(
      `SELECT device_id, revoked_at, revoked_by FROM devices t
        WHERE revoked_at IS NOT NULL AND ${missing("device_id")}`,
      type("device.revoked"),
    );
    for (const row of revoked.rows)
      pending.push({
        at: row.revoked_at,
        order: 3,
        kind: "revocations",
        event: auditEvents.deviceRevoked(
          row.device_id,
          row.revoked_at,
          row.revoked_by,
        ),
      });

    const reports = await client.query<{
      report_id: string;
      payload_sha256: string;
      signature: string;
      received_at: Date;
    }>(
      `SELECT report_id, payload_sha256, signature, received_at FROM reports t
        WHERE ${missing("report_id::text")}`,
      type("report.received"),
    );
    for (const row of reports.rows)
      pending.push({
        at: row.received_at,
        order: 1,
        kind: "reports",
        event: auditEvents.reportReceived(
          row.report_id,
          row.payload_sha256,
          row.signature,
          row.received_at.toISOString(),
        ),
      });

    const outputs = await client.query<
      AiOutputHashedRow & { created_at: Date }
    >(
      `SELECT ${AI_OUTPUT_HASHED_COLUMNS}, created_at FROM ai_outputs t
        WHERE ${missing("report_id::text")}`,
      type("ai.output_attached"),
    );
    for (const row of outputs.rows)
      pending.push({
        at: row.created_at,
        order: 2,
        kind: "ai_outputs",
        event: auditEvents.aiOutputAttached(
          row.report_id,
          await aiOutputSha256(row),
          row.created_at,
        ),
      });

    pending.sort(
      (a, b) => a.at.getTime() - b.at.getTime() || a.order - b.order,
    );
    for (const item of pending) {
      await appendAudit(client, {
        ...item.event,
        payload: { ...item.event.payload, backfilled: true },
      });
      result[item.kind] += 1;
    }
    return result;
  });
}
