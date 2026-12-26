import type { Pool, PoolClient } from "pg";
import {
  receiptV1Schema,
  type AuditEntry,
  type ReceiptV1,
  type SignedReceipt,
} from "@plainsight/shared";
import { appendAudit, auditEvents, inTransaction } from "./audit.js";
import type { ServerSigningKey } from "./serverKey.js";

// Receipt v1 (docs/ARCHITECTURE.md, section 3.2): the server's signed
// statement that it received a payload with this hash, at this time, and
// logged it at this position. The phone keeps it.

/**
 * Signs and stores the receipt for a report whose `report.received` entry was
 * just written. Runs inside that same transaction.
 */
export async function issueReceipt(
  client: PoolClient,
  key: ServerSigningKey,
  report: { report_id: string; payload_sha256: string; received_at: string },
  entry: Pick<AuditEntry, "seq" | "entry_hash">,
): Promise<SignedReceipt> {
  const receipt: ReceiptV1 = {
    v: 1,
    report_id: report.report_id,
    payload_sha256: report.payload_sha256,
    received_at: report.received_at,
    audit_seq: entry.seq,
    audit_entry_hash: entry.entry_hash,
    server_key_id: key.keyId,
  };
  const { canonical, signature } = key.sign(receipt);
  await client.query(
    `INSERT INTO receipts (report_id, audit_seq, receipt_canonical, server_key_id, signature)
     VALUES ($1, $2, $3, $4, $5)`,
    [report.report_id, entry.seq, canonical, key.keyId, signature],
  );
  return { receipt, signature };
}

/** The stored receipt, byte for byte as signed. Null when the report has none. */
export async function findReceipt(
  db: Pick<Pool | PoolClient, "query">,
  reportId: string,
): Promise<SignedReceipt | null> {
  const found = await db.query<{
    receipt_canonical: string;
    signature: string;
  }>("SELECT receipt_canonical, signature FROM receipts WHERE report_id = $1", [
    reportId,
  ]);
  const row = found.rows[0];
  if (!row) return null;
  return {
    receipt: receiptV1Schema.parse(JSON.parse(row.receipt_canonical)),
    signature: row.signature,
  };
}

/**
 * Receipts for reports that have a `report.received` entry and no receipt:
 * the reports that the backfill gave an entry. Run by the backfill command.
 */
export async function issueMissingReceipts(
  pool: Pool,
  key: ServerSigningKey,
): Promise<number> {
  return inTransaction(pool, async (client) => {
    const missing = await client.query<{
      report_id: string;
      payload_sha256: string;
      received_at: Date;
      seq: string;
      entry_hash: string;
    }>(
      `SELECT r.report_id, r.payload_sha256, r.received_at, a.seq, a.entry_hash
         FROM reports r
         JOIN audit_log a ON a.event_type = $1 AND a.subject_id = r.report_id::text
        WHERE NOT EXISTS (SELECT 1 FROM receipts x WHERE x.report_id = r.report_id)
        ORDER BY a.seq`,
      ["report.received"],
    );
    for (const row of missing.rows) {
      await issueReceipt(
        client,
        key,
        {
          report_id: row.report_id,
          payload_sha256: row.payload_sha256,
          received_at: row.received_at.toISOString(),
        },
        { seq: Number(row.seq), entry_hash: row.entry_hash },
      );
    }
    return missing.rows.length;
  });
}

/** The audit entry and the receipt for a new report, in its transaction. */
export async function logAndReceipt(
  client: PoolClient,
  key: ServerSigningKey,
  report: { report_id: string; payload_sha256: string; received_at: string },
  signature: string,
): Promise<SignedReceipt> {
  const entry = await appendAudit(
    client,
    await auditEvents.reportReceived(
      report.report_id,
      report.payload_sha256,
      signature,
      report.received_at,
    ),
  );
  return issueReceipt(client, key, report, entry);
}
