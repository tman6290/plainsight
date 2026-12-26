import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  toBase64Url,
  verifyChain,
  ZERO_HASH,
  type AiProcessResult,
  type AuditEntry,
} from "@plainsight/shared";
import { silentLogger } from "../src/log.js";
import {
  appendAudit,
  backfillAudit,
  inTransaction,
  readAuditEntries,
  readAuditHead,
  requireDeviceNamer,
  signatureSha256,
} from "../src/services/audit.js";
import { createJobWorker } from "../src/services/jobs.js";
import {
  createTestContext,
  dash,
  makeDevice,
  postReport,
  resetState,
  testDevice,
  typedPayload,
  type TestContext,
} from "./helpers.js";

// The hash-chained audit log: S4.4, S4.5 and S4.9, and the chain half of the
// prompt 05 acceptance checks.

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

const allEntries = (): Promise<AuditEntry[]> =>
  readAuditEntries(ctx.pool, 1, 1_000_000);

const aiResult: AiProcessResult = {
  transcript: null,
  translation_en: null,
  triage: {
    category: "logistics_delay",
    severity: 2,
    confidence: 0.91,
    reason: "The report describes materials arriving late.",
    abstained: false,
    model_id: "test/model",
    model_version: "rev-1",
  },
  timings_ms: { triage: 12 },
};

function worker() {
  return createJobWorker({
    // The worker runs as the API's restricted role, as it does in the server.
    pool: ctx.apiPool,
    ai: { process: () => Promise.resolve(aiResult) },
    audioDir: ctx.config.audioDir,
    logger: silentLogger,
    backoffMs: [0],
  });
}

/** The owner edits a log row behind the trigger, as demo moment 2 does. */
async function ownerEdit(sql: string, values: unknown[]): Promise<void> {
  await inTransaction(ctx.pool, async (client) => {
    await client.query(
      "ALTER TABLE audit_log DISABLE TRIGGER audit_log_no_update_or_delete",
    );
    await client.query(sql, values);
    await client.query(
      "ALTER TABLE audit_log ENABLE TRIGGER audit_log_no_update_or_delete",
    );
  });
}

describe("S4.4: each event writes an entry with the change it records", () => {
  it("logs an enrolment, a report, an AI output and a revocation, in one chain", async () => {
    const invite = await dash(ctx.app)
      .post("/v1/invites")
      .send({ count: 1 })
      .expect(201);
    const phone = makeDevice();
    await request(ctx.app)
      .post("/v1/devices")
      .send({
        invite_code: (invite.body as { invites: { code: string }[] }).invites[0]
          ?.code,
        public_key: toBase64Url(phone.spki),
      })
      .expect(201);

    const payload = typedPayload({ device_id: phone.deviceId });
    const filed = await postReport(ctx.app, payload, undefined, "clip", {
      device: phone,
    }).expect(201);
    expect(await worker().runOnce()).toBe(true);
    await dash(ctx.app)
      .post(`/v1/devices/${phone.deviceId}/revoke`)
      .expect(200);
    // A second revoke keeps the first record and writes no second entry.
    await dash(ctx.app)
      .post(`/v1/devices/${phone.deviceId}/revoke`)
      .expect(200);

    const entries = await allEntries();
    const deviceName = await requireDeviceNamer(ctx.pool);
    // resetState enrolled the shared test device first.
    expect(
      entries.map((entry) => [entry.event_type, entry.subject_id]),
    ).toEqual([
      ["device.enrolled", deviceName(testDevice.deviceId)],
      ["device.enrolled", deviceName(phone.deviceId)],
      ["report.received", payload.report_id],
      ["ai.output_attached", payload.report_id],
      ["device.revoked", deviceName(phone.deviceId)],
    ]);
    expect(entries[0]?.prev_hash).toBe(ZERO_HASH);
    expect(await verifyChain(entries)).toMatchObject({ ok: true, count: 5 });

    const received = entries[2];
    const stored = await ctx.pool.query<{
      payload_sha256: string;
      signature: string;
    }>("SELECT payload_sha256, signature FROM reports WHERE report_id = $1", [
      payload.report_id,
    ]);
    expect(received?.payload).toEqual({
      payload_sha256: stored.rows[0]?.payload_sha256,
      signature_sha256: await signatureSha256(stored.rows[0]?.signature ?? ""),
      received_at: (filed.body as { report: { received_at: string } }).report
        .received_at,
    });
    expect(Object.keys(entries[3]?.payload ?? {}).sort()).toEqual([
      "attached_at",
      "output_sha256",
    ]);
    expect(Object.keys(entries[4]?.payload ?? {}).sort()).toEqual([
      "revoked_at",
      "revoked_by",
    ]);
  });

  it("stores neither the report nor its entry when the transaction fails", async () => {
    const failing = createTestContext(
      {},
      {
        // Runs after the audit entry is written, inside the same transaction.
        afterInsert: () => Promise.reject(new Error("simulated fault")),
      },
    );
    try {
      const before = await readAuditHead(ctx.pool);
      await postReport(failing.app, typedPayload()).expect(500);
      const reports = await ctx.pool.query("SELECT 1 FROM reports");
      expect(reports.rowCount).toBe(0);
      expect(await readAuditHead(ctx.pool)).toEqual(before);
    } finally {
      await failing.close();
    }
  });

  it("writes no entry for a repeated upload or a refused one", async () => {
    const payload = typedPayload();
    await postReport(ctx.app, payload).expect(201);
    await postReport(ctx.app, payload).expect(200);
    await postReport(ctx.app, { ...payload, pu_id: "SIM-00130" }).expect(409);
    await postReport(ctx.app, typedPayload(), undefined, "clip", {
      signature: "A".repeat(86),
    }).expect(401);
    const entries = await allEntries();
    expect(
      entries.filter((entry) => entry.event_type === "report.received"),
    ).toHaveLength(1);
  });
});

describe("S4.9: payloads hold ids and hashes", () => {
  it("holds no report text, no device id on a report entry, and no username", async () => {
    const payload = typedPayload({
      text: "Zanzibar-marker: the presiding officer arrived late.",
    });
    await postReport(ctx.app, payload).expect(201);
    await worker().runOnce();
    await dash(ctx.app)
      .post(`/v1/devices/${testDevice.deviceId}/revoke`)
      .expect(200);

    const dump = await ctx.pool.query<{ row: string }>(
      "SELECT a::text AS row FROM audit_log a ORDER BY seq",
    );
    const text = dump.rows.map((row) => row.row).join("\n");
    expect(text).not.toContain("Zanzibar");
    expect(text).not.toContain("presiding");
    expect(text).not.toContain("materials arriving late");
    expect(text).not.toContain("admin-01");
    const entries = await allEntries();
    const received = entries.find(
      (entry) => entry.event_type === "report.received",
    );
    // The public log must not link a report to a device: no entry holds a
    // device id or a signature (unlinkable.test.ts repeats the attack).
    expect(received).toBeDefined();
    expect(text).not.toContain(testDevice.deviceId);
    const stored = await ctx.pool.query<{ signature: string }>(
      "SELECT signature FROM reports",
    );
    expect(stored.rows[0]?.signature).toHaveLength(86);
    expect(text).not.toContain(stored.rows[0]?.signature);
    for (const entry of entries) {
      for (const value of Object.values(entry.payload)) {
        expect(["string", "number", "boolean"]).toContain(typeof value);
        if (typeof value === "string")
          expect(value.length).toBeLessThanOrEqual(86);
      }
    }
  });

  it("refuses a payload value that is not an id, a hash, a time or a flag", async () => {
    await expect(
      inTransaction(ctx.apiPool, (client) =>
        appendAudit(client, {
          eventType: "report.received",
          subjectId: "x",
          payload: { nested: { text: "no" } } as never,
        }),
      ),
    ).rejects.toThrow();
  });
});

describe("the chain in the database", () => {
  it("verifies a chain of 1,000 entries, and a one-byte change fails at the right seq", async () => {
    await inTransaction(ctx.apiPool, async (client) => {
      for (let i = 0; i < 999; i += 1) {
        await appendAudit(client, {
          eventType: "report.received",
          subjectId: `subject-${i}`,
          payload: { n: i },
        });
      }
    });
    const entries = await allEntries();
    expect(entries).toHaveLength(1000); // with the enrolment from resetState
    expect(await verifyChain(entries)).toMatchObject({ ok: true, count: 1000 });

    for (const [seq, sql, value] of [
      [1, "UPDATE audit_log SET subject_id = $2 WHERE seq = $1", "y"],
      [
        500,
        "UPDATE audit_log SET payload = jsonb_set(payload, '{n}', $2::jsonb) WHERE seq = $1",
        "7",
      ],
      [
        733,
        "UPDATE audit_log SET created_at = created_at + ($2 || ' milliseconds')::interval WHERE seq = $1",
        "1",
      ],
      [
        1000,
        "UPDATE audit_log SET event_type = $2 WHERE seq = $1",
        "report.receiveb",
      ],
    ] as const) {
      const original = entries[seq - 1] as AuditEntry;
      await ownerEdit(sql, [seq, value]);
      const result = await verifyChain(await allEntries());
      expect(result).toMatchObject({ ok: false, broken_seq: seq });
      // Put the row back, and the chain verifies again.
      await ownerEdit(
        "UPDATE audit_log SET subject_id = $2, payload = $3, created_at = $4, event_type = $5 WHERE seq = $1",
        [
          seq,
          original.subject_id,
          JSON.stringify(original.payload),
          original.created_at,
          original.event_type,
        ],
      );
      expect(await verifyChain(await allEntries())).toMatchObject({ ok: true });
    }
  }, 120_000);

  it("names the gap when the owner removes an entry", async () => {
    await inTransaction(ctx.apiPool, async (client) => {
      for (let i = 0; i < 5; i += 1)
        await appendAudit(client, {
          eventType: "report.received",
          subjectId: `subject-${i}`,
          payload: {},
        });
    });
    await ownerEdit("DELETE FROM audit_log WHERE seq = $1", [3]);
    expect(await verifyChain(await allEntries())).toEqual({
      ok: false,
      broken_seq: 3,
      reason: "seq_gap",
    });
  });

  it("keeps one chain under concurrent appends", async () => {
    // Forty transactions at once, on separate connections.
    await Promise.all(
      Array.from({ length: 40 }, (_, i) =>
        inTransaction(ctx.apiPool, (client) =>
          appendAudit(client, {
            eventType: "report.received",
            subjectId: `writer-${i}`,
            payload: { n: i },
          }),
        ),
      ),
    );
    // And twenty real uploads at once, each with its own transaction.
    await Promise.all(
      Array.from({ length: 20 }, () =>
        postReport(ctx.app, typedPayload()).expect(201),
      ),
    );
    const entries = await allEntries();
    expect(entries).toHaveLength(61);
    expect(entries.map((entry) => entry.seq)).toEqual(
      Array.from({ length: 61 }, (_, i) => i + 1),
    );
    expect(await verifyChain(entries)).toMatchObject({ ok: true, count: 61 });
  });

  it("the database refuses an entry that does not extend the head", async () => {
    const head = await readAuditHead(ctx.pool);
    if (!head) throw new Error("expected an entry");
    const insert = (seq: number, prev: string, hash: string) =>
      ctx.apiPool.query(
        `INSERT INTO audit_log (seq, prev_hash, entry_hash, event_type, subject_id, payload, created_at)
         VALUES ($1, $2, $3, 'report.received', 'x', '{}', now())`,
        [seq, prev, hash],
      );
    // A skipped seq, a fork at the head's own seq, and a wrong prev_hash.
    await expect(
      insert(head.seq + 2, head.entry_hash, "aa".repeat(32)),
    ).rejects.toThrow(/does not extend the head/);
    await expect(
      insert(head.seq, head.prev_hash, "bb".repeat(32)),
    ).rejects.toThrow(/does not extend the head/);
    await expect(
      insert(head.seq + 1, "cc".repeat(32), "dd".repeat(32)),
    ).rejects.toThrow(/does not extend the head/);
    expect(await allEntries()).toHaveLength(1);
  });
});

describe("S4.5: the log is append-only", () => {
  beforeEach(async () => {
    await postReport(ctx.app, typedPayload()).expect(201);
  });

  it("the API role cannot update, delete or truncate an entry", async () => {
    const role = await ctx.apiPool.query<{ name: string; super: boolean }>(
      "SELECT current_user AS name, usesuper AS super FROM pg_user WHERE usename = current_user",
    );
    expect(role.rows[0]).toEqual({ name: "plainsight_api_test", super: false });

    for (const sql of [
      "UPDATE audit_log SET subject_id = 'changed' WHERE seq = 1",
      "DELETE FROM audit_log WHERE seq = 1",
      "TRUNCATE audit_log",
      "ALTER TABLE audit_log DISABLE TRIGGER audit_log_no_update_or_delete",
      "DROP TABLE audit_log",
    ]) {
      await expect(ctx.apiPool.query(sql)).rejects.toMatchObject({
        code: "42501", // insufficient_privilege
      });
    }
    const grants = await ctx.pool.query<{ privilege_type: string }>(
      `SELECT privilege_type FROM information_schema.role_table_grants
        WHERE table_name = 'audit_log' AND grantee = 'plainsight_api'
        ORDER BY privilege_type`,
    );
    expect(grants.rows.map((row) => row.privilege_type)).toEqual([
      "INSERT",
      "SELECT",
    ]);
    expect(await allEntries()).toHaveLength(2);
  });

  it("a trigger refuses update, delete and truncate for the owner too", async () => {
    for (const sql of [
      "UPDATE audit_log SET subject_id = 'changed' WHERE seq = 1",
      "DELETE FROM audit_log WHERE seq = 1",
      "TRUNCATE audit_log CASCADE",
    ]) {
      await expect(ctx.pool.query(sql)).rejects.toThrow(/append-only/);
    }
    expect(await allEntries()).toHaveLength(2);
  });

  it("the API role can clear a report's audio path and change no other column", async () => {
    for (const column of [
      "text",
      "payload_canonical",
      "payload_sha256",
      "signature",
      "pu_id",
      "device_id",
      "received_at",
      "status",
    ]) {
      await expect(
        ctx.apiPool.query(
          `UPDATE reports SET ${column} = ${column} WHERE false`,
        ),
      ).rejects.toMatchObject({ code: "42501" });
    }
    await expect(
      ctx.apiPool.query("UPDATE reports SET audio_path = NULL WHERE false"),
    ).resolves.toBeDefined();
  });

  it("the API role cannot delete a report, a device or an AI output", async () => {
    for (const table of ["reports", "devices", "ai_outputs"]) {
      await expect(
        ctx.apiPool.query(`DELETE FROM ${table}`),
      ).rejects.toMatchObject({ code: "42501" });
    }
  });
});

describe("backfill", () => {
  it("writes entries for rows that predate the log, in time order, marked, and once", async () => {
    // Rows written behind the API, as they stood before migration 005.
    const old = makeDevice();
    await ctx.pool.query(
      "INSERT INTO devices (device_id, public_key, enrolled_at) VALUES ($1, $2, '2026-11-30T08:00:00Z')",
      [old.deviceId, old.spki],
    );
    const payload = typedPayload({ device_id: old.deviceId });
    await ctx.pool.query(
      `INSERT INTO reports (report_id, device_id, pu_id, captured_at, received_at, input_mode,
                            language_hint, text, payload_canonical, payload_sha256, signature)
       VALUES ($1, $2, $3, $4, '2026-11-30T09:00:00Z', 'text', 'en', $5, '{}', $6, $7)`,
      [
        payload.report_id,
        old.deviceId,
        payload.pu_id,
        payload.captured_at,
        payload.text,
        "ab".repeat(32),
        old.sign(payload),
      ],
    );
    await ctx.pool.query(
      `INSERT INTO ai_outputs (report_id, category, severity, confidence, reason,
                               triage_model_id, triage_model_version, abstained, created_at)
       VALUES ($1, 'logistics_delay', 2, 0.83, 'r', 'm', 'v', false, '2026-11-30T09:00:05Z')`,
      [payload.report_id],
    );
    const admin = await ctx.pool.query<{ coordinator_id: string }>(
      "SELECT coordinator_id FROM coordinators LIMIT 1",
    );
    await ctx.pool.query(
      "UPDATE devices SET revoked_at = '2026-11-30T10:00:00Z', revoked_by = $2 WHERE device_id = $1",
      [old.deviceId, admin.rows[0]?.coordinator_id],
    );

    expect(await backfillAudit(ctx.pool)).toEqual({
      devices: 1,
      revocations: 1,
      reports: 1,
      ai_outputs: 1,
    });
    const entries = await allEntries();
    expect(
      entries
        .slice(1)
        .map((entry) => [entry.event_type, entry.payload["backfilled"]]),
    ).toEqual([
      ["device.enrolled", true],
      ["report.received", true],
      ["ai.output_attached", true],
      ["device.revoked", true],
    ]);
    expect(entries[2]?.payload["received_at"]).toBe("2026-11-30T09:00:00.000Z");
    // The entry itself carries the time of the backfill, not of the event.
    expect(Date.parse(entries[2]?.created_at ?? "")).toBeGreaterThan(
      Date.parse("2026-12-01T00:00:00Z"),
    );
    expect(await verifyChain(entries)).toMatchObject({ ok: true, count: 5 });

    expect(await backfillAudit(ctx.pool)).toEqual({
      devices: 0,
      revocations: 0,
      reports: 0,
      ai_outputs: 0,
    });
    expect(await allEntries()).toHaveLength(5);
  });
});
