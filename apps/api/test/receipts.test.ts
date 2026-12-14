import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Express } from "express";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  auditEntriesSchema,
  canonicalJson,
  checkpointListSchema,
  latestCheckpointSchema,
  reportAckSchema,
  serverKeysSchema,
  verifyReceipt,
  verifyReceiptSignature,
  verifySigned,
  type ReceiptV1,
  CSRF_HEADER,
  type SignedReceipt,
} from "@plainsight/shared";
import { createApp } from "../src/app.js";
import { silentLogger } from "../src/log.js";
import { readAuditEntries, readAuditHead } from "../src/services/audit.js";
import { signCheckpoint } from "../src/services/checkpoints.js";
import {
  createServerKeyFile,
  generateServerKey,
  loadServerKey,
  registerServerKey,
} from "../src/services/serverKey.js";
import {
  createTestContext,
  dash,
  openSession,
  postReport,
  resetState,
  TEST_ORIGIN,
  typedPayload,
  type TestContext,
} from "./helpers.js";

// The server key, signed receipts and checkpoints: S4.2, S4.7 and S4.8, and
// the receipt half of the prompt 05 acceptance checks.

let ctx: TestContext;

beforeAll(() => {
  ctx = createTestContext();
});
afterAll(async () => {
  await ctx.close();
});
beforeEach(async () => {
  await resetState(ctx);
});

async function file(app: Express = ctx.app): Promise<SignedReceipt> {
  const res = await postReport(app, typedPayload()).expect(201);
  const ack = reportAckSchema.parse(res.body);
  return { receipt: ack.receipt, signature: ack.signature };
}

/** Reads the public routes, as a phone would, and returns what a check needs. */
async function evidence(signed: SignedReceipt, app: Express = ctx.app) {
  const keys = serverKeysSchema.parse(
    (await request(app).get("/v1/keys").expect(200)).body,
  ).keys;
  const checkpoint = latestCheckpointSchema.parse(
    (await request(app).get("/v1/checkpoint").expect(200)).body,
  ).checkpoint;
  const entries = checkpoint
    ? auditEntriesSchema.parse(
        (
          await request(app)
            .get("/v1/audit/entries")
            .query({
              from: signed.receipt.audit_seq,
              to: checkpoint.checkpoint.seq,
            })
            .expect(200)
        ).body,
      ).entries
    : [];
  return { keys, checkpoint, entries };
}

describe("receipt v1", () => {
  it("comes back from the upload, signed, in the transaction that logs the report", async () => {
    const payload = typedPayload();
    const res = await postReport(ctx.app, payload).expect(201);
    const ack = reportAckSchema.parse(res.body);

    // Field for field, as docs/ARCHITECTURE.md section 3.2 lists them.
    expect(Object.keys(ack.receipt)).toEqual([
      "v",
      "report_id",
      "payload_sha256",
      "received_at",
      "audit_seq",
      "audit_entry_hash",
      "server_key_id",
    ]);
    const entry = (await readAuditHead(ctx.pool))!;
    expect(ack.receipt).toEqual({
      v: 1,
      report_id: payload.report_id,
      payload_sha256: ack.report.payload_sha256,
      received_at: ack.report.received_at,
      audit_seq: entry.seq,
      audit_entry_hash: entry.entry_hash,
      server_key_id: ctx.serverKey.keyId,
    });
    expect(entry.event_type).toBe("report.received");
    expect(entry.subject_id).toBe(payload.report_id);

    const stored = await ctx.pool.query<{
      receipt_canonical: string;
      signature: string;
    }>("SELECT receipt_canonical, signature FROM receipts");
    expect(stored.rows).toEqual([
      {
        receipt_canonical: canonicalJson(ack.receipt),
        signature: ack.signature,
      },
    ]);
  });

  it("a repeated upload returns the same receipt (S4.2)", async () => {
    const payload = typedPayload();
    const first = await postReport(ctx.app, payload).expect(201);
    const again = await postReport(ctx.app, payload).expect(200);
    const third = await postReport(ctx.app, payload).expect(200);
    const a = reportAckSchema.parse(first.body);
    expect(reportAckSchema.parse(again.body)).toEqual(a);
    expect(reportAckSchema.parse(third.body)).toEqual(a);
    const count = await ctx.pool.query("SELECT 1 FROM receipts");
    expect(count.rowCount).toBe(1);
  });

  it("gives each of twenty simultaneous uploads its own receipt and log position", async () => {
    const answers = await Promise.all(
      Array.from({ length: 20 }, () =>
        postReport(ctx.app, typedPayload()).expect(201),
      ),
    );
    const receipts = answers.map((res) => reportAckSchema.parse(res.body));
    const entries = await readAuditEntries(ctx.pool, 1, 100);
    for (const { receipt } of receipts) {
      const entry = entries.find((item) => item.seq === receipt.audit_seq);
      expect(entry?.entry_hash).toBe(receipt.audit_entry_hash);
      expect(entry?.subject_id).toBe(receipt.report_id);
    }
    expect(new Set(receipts.map((r) => r.receipt.audit_seq)).size).toBe(20);
  });

  it("verifies, and fails after any field changes", async () => {
    const signed = await file();
    await signCheckpoint(ctx.apiPool, ctx.serverKey);
    const { keys, checkpoint, entries } = await evidence(signed);
    expect(
      await verifyReceipt(signed, keys, checkpoint, entries),
    ).toMatchObject({
      ok: true,
    });

    const other = "cd".repeat(32);
    const changes: Partial<ReceiptV1>[] = [
      { report_id: typedPayload().report_id },
      { payload_sha256: other },
      { received_at: "2026-12-02T09:00:00.002Z" },
      { audit_seq: signed.receipt.audit_seq + 1 },
      { audit_entry_hash: other },
      { server_key_id: other },
    ];
    for (const change of changes) {
      const tampered = {
        receipt: { ...signed.receipt, ...change },
        signature: signed.signature,
      };
      expect(await verifyReceiptSignature(tampered, keys)).not.toBe("ok");
      expect(
        (await verifyReceipt(tampered, keys, checkpoint, entries)).ok,
      ).toBe(false);
    }
  });

  it("is refused when a stranger's key signed it", async () => {
    const signed = await file();
    const { keys } = await evidence(signed);
    const forged = {
      receipt: signed.receipt,
      signature: generateServerKey().sign(signed.receipt).signature,
    };
    expect(await verifyReceiptSignature(forged, keys)).toBe("bad_signature");
  });

  it("still proves the original after someone edits the stored report", async () => {
    const payload = typedPayload({ pu_id: "SIM-00129" });
    const res = await postReport(ctx.app, payload).expect(201);
    const ack = reportAckSchema.parse(res.body);
    const signed = { receipt: ack.receipt, signature: ack.signature };
    await signCheckpoint(ctx.apiPool, ctx.serverKey);

    await ctx.pool.query(
      "UPDATE reports SET pu_id = 'SIM-00130', text = 'Changed.' WHERE report_id = $1",
      [payload.report_id],
    );
    const { keys, checkpoint, entries } = await evidence(signed);
    expect(
      await verifyReceipt(signed, keys, checkpoint, entries),
    ).toMatchObject({
      ok: true,
    });
    // The receipt's hash is the hash of what the observer signed.
    expect(signed.receipt.payload_sha256).toBe(ack.report.payload_sha256);
  });

  it("no longer matches a log that someone rewrote", async () => {
    const signed = await file();
    await signCheckpoint(ctx.apiPool, ctx.serverKey);
    const client = await ctx.pool.connect();
    try {
      await client.query("BEGIN");
      await client.query(
        "ALTER TABLE audit_log DISABLE TRIGGER audit_log_no_update_or_delete",
      );
      await client.query(
        `UPDATE audit_log SET payload = jsonb_set(payload, '{payload_sha256}', $2::jsonb)
          WHERE seq = $1`,
        [signed.receipt.audit_seq, JSON.stringify("ee".repeat(32))],
      );
      await client.query(
        "ALTER TABLE audit_log ENABLE TRIGGER audit_log_no_update_or_delete",
      );
      await client.query("COMMIT");
    } finally {
      client.release();
    }
    const { keys, checkpoint, entries } = await evidence(signed);
    expect(await verifyReceipt(signed, keys, checkpoint, entries)).toEqual({
      ok: false,
      reason: "entry_mismatch",
    });
  });
});

describe("S4.7: the server key", () => {
  it("serves the public key without sign-in, named by the hash of the key", async () => {
    const res = await request(ctx.app).get("/v1/keys").expect(200);
    const body = serverKeysSchema.parse(res.body);
    expect(body.current).toBe(ctx.serverKey.keyId);
    expect(body.keys).toHaveLength(1);
    expect(body.keys[0]?.server_key_id).toBe(ctx.serverKey.keyId);
    expect(Buffer.from(body.keys[0]?.public_key ?? "", "base64url")).toEqual(
      ctx.serverKey.publicKey,
    );
    expect(JSON.stringify(res.body)).not.toMatch(/PRIVATE|pkcs8/i);
  });

  it("keeps an old key listed after a change, so an old receipt still verifies", async () => {
    const old = await file();
    // A second API process with a new key, on the same database.
    const rotated = createTestContext();
    const newKey = generateServerKey();
    await registerServerKey(ctx.pool, newKey);
    const app = createApp({
      config: rotated.config,
      pool: rotated.apiPool,
      logger: silentLogger,
      serverKey: newKey,
    });
    try {
      const fresh = await file(app);
      expect(fresh.receipt.server_key_id).toBe(newKey.keyId);
      const keys = serverKeysSchema.parse(
        (await request(app).get("/v1/keys").expect(200)).body,
      );
      expect(keys.current).toBe(newKey.keyId);
      expect(keys.keys.map((key) => key.server_key_id).sort()).toEqual(
        [ctx.serverKey.keyId, newKey.keyId].sort(),
      );
      expect(await verifyReceiptSignature(old, keys.keys)).toBe("ok");
      expect(await verifyReceiptSignature(fresh, keys.keys)).toBe("ok");
    } finally {
      await rotated.close();
    }
  });

  it("the API role cannot change or remove a key, a receipt or a checkpoint", async () => {
    await file();
    await signCheckpoint(ctx.apiPool, ctx.serverKey);
    for (const [table, column] of [
      ["server_keys", "public_key"],
      ["receipts", "signature"],
      ["checkpoints", "signature"],
    ]) {
      await expect(
        ctx.apiPool.query(`DELETE FROM ${table}`),
      ).rejects.toMatchObject({ code: "42501" });
      await expect(
        ctx.apiPool.query(`UPDATE ${table} SET ${column} = ${column}`),
      ).rejects.toMatchObject({ code: "42501" });
    }
  });

  it("the key file holds a P-256 key, is never replaced, and a missing one says how to make it", () => {
    const dir = mkdtempSync(join(tmpdir(), "plainsight-key-"));
    try {
      const path = join(dir, "keys", "server.pem");
      expect(() => loadServerKey(path)).toThrow(/npm run key:generate/);
      const made = createServerKeyFile(path);
      expect(readFileSync(path, "utf8")).toMatch(
        /^-----BEGIN PRIVATE KEY-----/,
      );
      expect(loadServerKey(path).keyId).toBe(made.keyId);
      expect(made.keyId).toMatch(/^[0-9a-f]{64}$/);
      expect(() => createServerKeyFile(path)).toThrow(/already exists/);
      expect(loadServerKey(path).keyId).toBe(made.keyId);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("S4.8: checkpoints", () => {
  it("signs the head, serves it without sign-in, and logs the signing", async () => {
    expect(
      latestCheckpointSchema.parse(
        (await request(ctx.app).get("/v1/checkpoint").expect(200)).body,
      ).checkpoint,
    ).toBeNull();

    await file();
    const head = (await readAuditHead(ctx.pool))!;
    const signed = await signCheckpoint(ctx.apiPool, ctx.serverKey);
    expect(signed?.checkpoint).toMatchObject({
      seq: head.seq,
      head_hash: head.entry_hash,
    });
    // The signed body holds exactly the three fields of section 3.2.
    expect(Object.keys(signed?.checkpoint ?? {})).toEqual([
      "seq",
      "head_hash",
      "issued_at",
    ]);

    const served = latestCheckpointSchema.parse(
      (await request(ctx.app).get("/v1/checkpoint").expect(200)).body,
    ).checkpoint;
    expect(served).toEqual(signed);
    const keys = serverKeysSchema.parse(
      (await request(ctx.app).get("/v1/keys")).body,
    ).keys;
    expect(
      await verifySigned(
        served?.checkpoint,
        served?.server_key_id ?? "",
        served?.signature ?? "",
        keys,
      ),
    ).toBe(true);
    expect(
      await verifySigned(
        { ...served?.checkpoint, seq: head.seq + 1 },
        served?.server_key_id ?? "",
        served?.signature ?? "",
        keys,
      ),
    ).toBe(false);

    const logged = (await readAuditHead(ctx.pool))!;
    expect(logged.event_type).toBe("checkpoint.signed");
    expect(logged.seq).toBe(head.seq + 1);
    expect(logged.payload).toMatchObject({
      seq: head.seq,
      head_hash: head.entry_hash,
    });
  });

  it("signs nothing when the log holds nothing new", async () => {
    await file();
    expect(await signCheckpoint(ctx.apiPool, ctx.serverKey)).not.toBeNull();
    expect(await signCheckpoint(ctx.apiPool, ctx.serverKey)).toBeNull();
    expect(await signCheckpoint(ctx.apiPool, ctx.serverKey)).toBeNull();
    await file();
    expect(await signCheckpoint(ctx.apiPool, ctx.serverKey)).not.toBeNull();
    const list = checkpointListSchema.parse(
      (await request(ctx.app).get("/v1/checkpoints").expect(200)).body,
    );
    expect(list.checkpoints).toHaveLength(2);
    // Newest first.
    expect(list.checkpoints[0]?.checkpoint.seq).toBeGreaterThan(
      list.checkpoints[1]?.checkpoint.seq ?? 0,
    );
  });

  it("an admin signs one on request; a coordinator and a stranger cannot", async () => {
    await file();
    const made = await dash(ctx.app).post("/v1/checkpoints").expect(201);
    expect((made.body as { created: boolean }).created).toBe(true);
    const again = await dash(ctx.app).post("/v1/checkpoints").expect(200);
    expect((again.body as { created: boolean }).created).toBe(false);
    expect((again.body as { checkpoint: unknown }).checkpoint).toEqual(
      (made.body as { checkpoint: unknown }).checkpoint,
    );

    await request(ctx.app).post("/v1/checkpoints").expect(401);
    const coordinator = await openSession(ctx.pool, "coordinator");
    await request(ctx.app)
      .post("/v1/checkpoints")
      .set("Cookie", coordinator.cookie)
      .set("Origin", TEST_ORIGIN)
      .set(CSRF_HEADER, coordinator.csrf)
      .expect(403);
  });
});

describe("public log entries", () => {
  it("serves entries by position, with ids and hashes and no report text", async () => {
    const payload = typedPayload({ text: "Zanzibar-marker report text." });
    await postReport(ctx.app, payload).expect(201);
    const res = await request(ctx.app)
      .get("/v1/audit/entries")
      .query({ from: 1, to: 50 })
      .expect(200);
    const { entries } = auditEntriesSchema.parse(res.body);
    expect(entries.map((entry) => entry.event_type)).toEqual([
      "device.enrolled",
      "report.received",
    ]);
    const text = JSON.stringify(res.body);
    expect(text).not.toContain("Zanzibar");
    // A report's entry names no device, so the public log links none to a report.
    expect(JSON.stringify(entries[1])).not.toContain(payload.device_id);
    expect(text).not.toContain(payload.pu_id);
  });

  it("refuses a bad range, a wide range and an unknown field", async () => {
    for (const query of [
      {},
      { from: 0, to: 5 },
      { from: 5, to: 4 },
      { from: 1, to: 1001 },
      { from: 1, to: 5, extra: 1 },
      { from: "1 OR 1=1", to: 5 },
    ]) {
      await request(ctx.app).get("/v1/audit/entries").query(query).expect(400);
    }
    await request(ctx.app)
      .get("/v1/audit/entries")
      .query({ from: 1, to: 1000 })
      .expect(200);
  });

  it("caps public reads for the whole API", async () => {
    const tight = createTestContext({ publicReadsPerMinute: 3 });
    try {
      for (let i = 0; i < 3; i += 1)
        await request(tight.app).get("/v1/keys").expect(200);
      await request(tight.app).get("/v1/checkpoint").expect(429);
    } finally {
      await tight.close();
    }
  });
});
