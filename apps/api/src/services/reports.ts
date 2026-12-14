import type { Pool, PoolClient } from "pg";
import {
  audioContainerOf,
  canonicalJson,
  reportPayloadV1Schema,
  sha256Hex,
  signatureSchema,
  utf8Bytes,
  type ReportPayloadV1,
  type ReportStatus,
} from "@plainsight/shared";
import { HttpError } from "../http/errors.js";
import { magicBytesMatch, type AudioStore } from "./audio.js";

export interface StoredReport {
  report_id: string;
  payload_sha256: string;
  received_at: string;
  status: ReportStatus;
}

export interface Submission {
  payload: ReportPayloadV1;
  payloadCanonical: string;
  payloadSha256: string;
  /** The device's signature over `payloadCanonical`, base64url. */
  signature: string;
}

/**
 * Seams around the store.
 * - `verify` runs before anything is stored. The app checks the device
 *   signature over `payloadCanonical` here and throws an HttpError to refuse.
 * - `afterInsert` runs inside the transaction that inserts a new report.
 *   Prompt 03 enqueues the AI job here; prompt 05 writes the audit entry.
 */
export interface ReportHooks {
  verify?: (submission: Submission) => Promise<void>;
  afterInsert?: (
    client: PoolClient,
    report: StoredReport,
    submission: Submission,
  ) => Promise<void>;
}

export interface ReportService {
  submit(
    rawPayload: unknown,
    rawSignature: unknown,
    audio: Uint8Array<ArrayBuffer> | null,
  ): Promise<{ created: boolean; report: StoredReport }>;
  audioFor(
    reportId: string,
  ): Promise<{ fileName: string; mime: string } | null>;
}

interface StoredRow {
  report_id: string;
  payload_sha256: string;
  received_at: Date;
  status: ReportStatus;
}

const toStored = (row: StoredRow): StoredReport => ({
  report_id: row.report_id,
  payload_sha256: row.payload_sha256,
  received_at: row.received_at.toISOString(),
  status: row.status,
});

export function createReportService(
  pool: Pool,
  audioStore: AudioStore,
  hooks: ReportHooks = {},
): ReportService {
  async function findStored(reportId: string): Promise<StoredRow | null> {
    const found = await pool.query<StoredRow>(
      "SELECT report_id, payload_sha256, received_at, status FROM reports WHERE report_id = $1",
      [reportId],
    );
    return found.rows[0] ?? null;
  }

  /** The duplicate rule: same id and same hash returns the stored report; a different hash is a conflict. */
  function sameOrConflict(
    existing: StoredRow,
    payloadSha256: string,
  ): StoredReport {
    if (existing.payload_sha256 !== payloadSha256) {
      throw new HttpError(
        409,
        "report_conflict",
        "A different report already uses this report id.",
      );
    }
    return toStored(existing);
  }

  return {
    async submit(rawPayload, rawSignature, audio) {
      const parsed = reportPayloadV1Schema.safeParse(rawPayload);
      if (!parsed.success) {
        const fields = [
          ...new Set(
            parsed.error.issues.map(
              (issue) => issue.path.join(".") || "payload",
            ),
          ),
        ];
        throw new HttpError(
          400,
          "invalid_request",
          `The report payload is invalid: ${fields.join(", ")}.`,
        );
      }
      const signature = signatureSchema.safeParse(rawSignature);
      if (!signature.success) {
        throw new HttpError(
          400,
          "invalid_request",
          "The report needs a signature from this phone's key.",
        );
      }
      const payload = parsed.data;
      const payloadCanonical = canonicalJson(payload);
      const payloadSha256 = await sha256Hex(utf8Bytes(payloadCanonical));
      const submission: Submission = {
        payload,
        payloadCanonical,
        payloadSha256,
        signature: signature.data,
      };

      await hooks.verify?.(submission);

      const existing = await findStored(payload.report_id);
      if (existing)
        return {
          created: false,
          report: sameOrConflict(existing, payloadSha256),
        };

      const unit = await pool.query(
        "SELECT 1 FROM polling_units WHERE pu_id = $1",
        [payload.pu_id],
      );
      if (unit.rowCount === 0) {
        throw new HttpError(
          400,
          "unknown_polling_unit",
          "No such polling unit.",
        );
      }

      let audioPath: string | null = null;
      if (payload.audio_sha256 !== null && payload.audio_mime !== null) {
        if (!audio)
          throw new HttpError(
            400,
            "audio_missing",
            "The payload names an audio file and none arrived.",
          );
        const container = audioContainerOf(payload.audio_mime);
        if (!container || !magicBytesMatch(audio, container)) {
          throw new HttpError(
            415,
            "unsupported_audio",
            "The audio must be WebM or MP4, as the payload states.",
          );
        }
        if ((await sha256Hex(audio)) !== payload.audio_sha256) {
          throw new HttpError(
            400,
            "audio_hash_mismatch",
            "The audio does not match the hash in the payload.",
          );
        }
        audioPath = await audioStore.save(
          audio,
          payload.audio_sha256,
          container,
        );
      } else if (audio) {
        throw new HttpError(
          400,
          "audio_unexpected",
          "An audio file arrived and the payload names none.",
        );
      }

      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        const inserted = await client.query<StoredRow>(
          `INSERT INTO reports
             (report_id, device_id, pu_id, captured_at, input_mode, language_hint, text,
              audio_sha256, audio_mime, audio_path, payload_canonical, payload_sha256, signature)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
           ON CONFLICT (report_id) DO NOTHING
           RETURNING report_id, payload_sha256, received_at, status`,
          [
            payload.report_id,
            payload.device_id,
            payload.pu_id,
            payload.captured_at,
            payload.input_mode,
            payload.language_hint,
            payload.text,
            payload.audio_sha256,
            payload.audio_mime,
            audioPath,
            payloadCanonical,
            payloadSha256,
            signature.data,
          ],
        );
        const row = inserted.rows[0];
        if (!row) {
          // Two uploads of one id raced. The other one won; apply the duplicate rule.
          await client.query("ROLLBACK");
          const winner = await findStored(payload.report_id);
          if (!winner)
            throw new Error("report vanished after a conflicting insert");
          return {
            created: false,
            report: sameOrConflict(winner, payloadSha256),
          };
        }
        const report = toStored(row);
        await hooks.afterInsert?.(client, report, submission);
        await client.query("COMMIT");
        return { created: true, report };
      } catch (error) {
        await client.query("ROLLBACK").catch(() => undefined);
        throw error;
      } finally {
        client.release();
      }
    },

    async audioFor(reportId) {
      const found = await pool.query<{
        audio_path: string | null;
        audio_mime: string | null;
      }>("SELECT audio_path, audio_mime FROM reports WHERE report_id = $1", [
        reportId,
      ]);
      const row = found.rows[0];
      if (!row || !row.audio_path || !row.audio_mime) return null;
      const container = audioContainerOf(row.audio_mime);
      if (!container) return null;
      return { fileName: row.audio_path, mime: `audio/${container}` };
    },
  };
}
