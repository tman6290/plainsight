import { rm } from "node:fs/promises";
import { basename, join } from "node:path";
import type { Pool } from "pg";
import type { Logger } from "../log.js";
import { appendAudit, inTransaction, lockAuditHead } from "./audit.js";

// Audio deletion after review (S5.4, docs/RED_LINES.md "Privacy"). A voice
// identifies its speaker, so the recording goes once a coordinator has
// reviewed the report and the retention window has passed. The deletion
// clears audio_path and nothing else: audio_sha256 is part of what the
// observer signed and stays, and the audit entry repeats it.

export interface AudioSweepDeps {
  pool: Pool;
  audioDir: string;
  /** Hours between the first review and the deletion. 0 deletes at the next sweep. */
  retentionHours: number;
  logger: Logger;
  now?: () => Date;
}

/** Deletes each recording whose time has come. Returns how many reports lost their audio. */
export async function sweepAudio(deps: AudioSweepDeps): Promise<number> {
  const now = deps.now ?? (() => new Date());
  const cutoff = new Date(now().getTime() - deps.retentionHours * 3_600_000);
  // Reviewed long enough ago, and no AI job still needs the file.
  const due = await deps.pool.query<{ report_id: string }>(
    `SELECT r.report_id FROM reports r
      WHERE r.audio_path IS NOT NULL
        AND (SELECT min(v.created_at) FROM reviews v WHERE v.report_id = r.report_id) <= $1
        AND NOT EXISTS (SELECT 1 FROM jobs j
                         WHERE j.report_id = r.report_id AND j.state IN ('queued', 'running'))
      ORDER BY r.report_id LIMIT 500`,
    [cutoff.toISOString()],
  );
  let deleted = 0;
  for (const { report_id } of due.rows) {
    const done = await inTransaction(deps.pool, async (client) => {
      await lockAuditHead(client);
      const held = await client.query<{
        audio_sha256: string;
        audio_path: string;
      }>(
        `SELECT audio_sha256, audio_path FROM reports
          WHERE report_id = $1 AND audio_path IS NOT NULL FOR UPDATE`,
        [report_id],
      );
      const row = held.rows[0];
      if (!row) return false;
      await client.query(
        "UPDATE reports SET audio_path = NULL WHERE report_id = $1",
        [report_id],
      );
      // Files are stored under their hash, so two reports with the same
      // recording share one file. It goes with the last of them.
      const shared = await client.query(
        "SELECT 1 FROM reports WHERE audio_path = $1 LIMIT 1",
        [row.audio_path],
      );
      if (shared.rowCount === 0) {
        // Before the commit: a failure here rolls the row back and the next
        // sweep tries again. A file that is already gone is fine.
        await rm(join(deps.audioDir, basename(row.audio_path)), {
          force: true,
        });
      }
      const deletedAt = now();
      await appendAudit(
        client,
        {
          eventType: "audio.deleted",
          subjectId: report_id,
          payload: {
            audio_sha256: row.audio_sha256,
            deleted_at: deletedAt.toISOString(),
          },
        },
        () => deletedAt,
      );
      return true;
    });
    if (done) deleted += 1;
  }
  // A count only (S5.6): no path and no report id.
  if (deleted > 0) deps.logger.info("audio_deleted", { count: deleted });
  return deleted;
}
