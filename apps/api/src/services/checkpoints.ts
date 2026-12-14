import type { Pool, PoolClient } from "pg";
import type { Checkpoint, SignedCheckpoint } from "@plainsight/shared";
import {
  appendAudit,
  inTransaction,
  lockAuditHead,
  readAuditHead,
} from "./audit.js";
import type { ServerSigningKey } from "./serverKey.js";

// Signed checkpoints (docs/ARCHITECTURE.md section 3.2, S4.8). The server
// signs {seq, head_hash, issued_at} on a schedule and on an admin's request.
// Anyone may read them. A copy kept outside the server, on a phone or in a
// public commit, conflicts with a log that someone rewrote afterwards.

type Queryable = Pick<Pool | PoolClient, "query">;

interface CheckpointRow {
  seq: string;
  head_hash: string;
  issued_at: Date;
  server_key_id: string;
  signature: string;
}

const COLUMNS = "seq, head_hash, issued_at, server_key_id, signature";

const toSigned = (row: CheckpointRow): SignedCheckpoint => ({
  checkpoint: {
    seq: Number(row.seq),
    head_hash: row.head_hash,
    issued_at: row.issued_at.toISOString(),
  },
  server_key_id: row.server_key_id,
  signature: row.signature,
});

export async function latestCheckpoint(
  db: Queryable,
): Promise<SignedCheckpoint | null> {
  const rows = await db.query<CheckpointRow>(
    `SELECT ${COLUMNS} FROM checkpoints ORDER BY seq DESC LIMIT 1`,
  );
  const row = rows.rows[0];
  return row ? toSigned(row) : null;
}

/** Newest first. */
export async function listCheckpoints(
  db: Queryable,
  limit = 200,
): Promise<SignedCheckpoint[]> {
  const rows = await db.query<CheckpointRow>(
    `SELECT ${COLUMNS} FROM checkpoints ORDER BY seq DESC LIMIT $1`,
    [limit],
  );
  return rows.rows.map(toSigned);
}

export async function countCheckpoints(db: Queryable): Promise<number> {
  const rows = await db.query<{ n: string }>(
    "SELECT count(*) AS n FROM checkpoints",
  );
  return Number(rows.rows[0]?.n ?? 0);
}

/**
 * Signs the head of the log, stores the checkpoint and writes a
 * `checkpoint.signed` entry, in one transaction.
 *
 * Returns null when there is nothing new to sign: the log is empty, or its
 * newest entry is the record of the last checkpoint. Without that rule an
 * idle server would sign its own previous signature for ever.
 */
export async function signCheckpoint(
  pool: Pool,
  key: ServerSigningKey,
  now: () => Date = () => new Date(),
): Promise<SignedCheckpoint | null> {
  return inTransaction(pool, async (client) => {
    await lockAuditHead(client);
    const head = await readAuditHead(client);
    if (!head || head.event_type === "checkpoint.signed") return null;
    const checkpoint: Checkpoint = {
      seq: head.seq,
      head_hash: head.entry_hash,
      issued_at: now().toISOString(),
    };
    const { signature } = key.sign(checkpoint);
    await client.query(
      `INSERT INTO checkpoints (${COLUMNS}) VALUES ($1, $2, $3, $4, $5)`,
      [
        checkpoint.seq,
        checkpoint.head_hash,
        checkpoint.issued_at,
        key.keyId,
        signature,
      ],
    );
    await appendAudit(
      client,
      {
        eventType: "checkpoint.signed",
        subjectId: String(checkpoint.seq),
        payload: {
          seq: checkpoint.seq,
          head_hash: checkpoint.head_hash,
          issued_at: checkpoint.issued_at,
          server_key_id: key.keyId,
          signature,
        },
      },
      now,
    );
    return { checkpoint, server_key_id: key.keyId, signature };
  });
}
