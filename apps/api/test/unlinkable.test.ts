import { createHash } from "node:crypto";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  auditEntriesSchema,
  auditEntryHash,
  canonicalJson,
  uuidv7,
  ZERO_HASH,
  type AuditEntry,
} from "@plainsight/shared";
import { silentLogger } from "../src/log.js";
import {
  backfillAudit,
  inTransaction,
  readAuditEntries,
} from "../src/services/audit.js";
import { sweepAudio } from "../src/services/audioRetention.js";
import { runTamperCheck } from "../src/services/tamper.js";
import {
  createTestContext,
  dash,
  enrolDirectly,
  fixture,
  makeDevice,
  postReport,
  resetState,
  testDevice,
  typedPayload,
  voicePayload,
  type TestContext,
} from "./helpers.js";

// S4.9: the public log must not lead from a report to the phone that sent it.
// This file repeats the attacks of docs/final-audit.md, finding 1. Each attack
// also runs on the log as it stood before the fix, where it must succeed: an
// attack that finds nothing in either log would prove nothing.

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

// --- Public key recovery from an ECDSA P-256 signature ---

type Point = [bigint, bigint] | null;
const P = 0xffffffff00000001000000000000000000000000ffffffffffffffffffffffffn;
const N = 0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551n;
const B = 0x5ac635d8aa3a93e7b3ebbd55769886bc651d06b0cc53b0f63bce3c3e27d2604bn;
const G: Point = [
  0x6b17d1f2e12c4247f8bce6e563a440f277037d812deb33a0f4a13945d898c296n,
  0x4fe342e2fe1a7f9b8ee7eb4a7c0f9e162bce33576b315ececbb6406837bf51f5n,
];
/** What comes before the point in the SPKI DER form of a P-256 key. */
const SPKI_PREFIX = Buffer.from(
  "3059301306072a8648ce3d020106082a8648ce3d030107034200",
  "hex",
);

const mod = (a: bigint, m: bigint): bigint => ((a % m) + m) % m;

function power(base: bigint, exponent: bigint, m: bigint): bigint {
  let result = 1n;
  let b = mod(base, m);
  for (let e = exponent; e > 0n; e >>= 1n) {
    if (e & 1n) result = (result * b) % m;
    b = (b * b) % m;
  }
  return result;
}

const inverse = (a: bigint, m: bigint): bigint => power(a, m - 2n, m);

function add(p: Point, q: Point): Point {
  if (!p) return q;
  if (!q) return p;
  if (p[0] === q[0] && mod(p[1] + q[1], P) === 0n) return null;
  const slope =
    p[0] === q[0]
      ? mod((3n * p[0] * p[0] - 3n) * inverse(2n * p[1], P), P)
      : mod((q[1] - p[1]) * inverse(q[0] - p[0], P), P);
  const x = mod(slope * slope - p[0] - q[0], P);
  return [x, mod(slope * (p[0] - x) - p[1], P)];
}

function multiply(k: bigint, point: Point): Point {
  let result: Point = null;
  let p = point;
  for (let n = k; n > 0n; n >>= 1n) {
    if (n & 1n) result = add(result, p);
    p = add(p, p);
  }
  return result;
}

/** The ids of the two devices that could have made this signature. */
function recoverDeviceIds(hashHex: string, signature: string): string[] {
  const raw = Buffer.from(signature, "base64url");
  if (raw.length !== 64) return [];
  const r = BigInt(`0x${raw.subarray(0, 32).toString("hex")}`);
  const s = BigInt(`0x${raw.subarray(32).toString("hex")}`);
  const z = BigInt(`0x${hashHex}`);
  const y = power(r ** 3n - 3n * r + B, (P + 1n) / 4n, P);
  return [y, P - y].flatMap((candidate) => {
    const sum = add(multiply(s, [r, candidate]), multiply(mod(-z, N), G));
    const key = multiply(inverse(r, N), sum);
    if (!key) return [];
    const hex = key.map((n) => n.toString(16).padStart(64, "0")).join("");
    return createHash("sha256")
      .update(SPKI_PREFIX)
      .update(Buffer.from(`04${hex}`, "hex"))
      .digest("hex");
  });
}

// --- The three attacks. Each returns report id to device id. ---

const sha256 = (text: string): string =>
  createHash("sha256").update(text).digest("hex");
const HINTS = [null, "en", "pcm", "ha", "yo", "ig"];
const MIMES = ["audio/webm;codecs=opus", "audio/mp4"];

const ofType = (entries: AuditEntry[], type: string) =>
  entries.filter((entry) => entry.event_type === type);
const deviceNames = (entries: AuditEntry[]) =>
  ofType(entries, "device.enrolled").map((entry) => entry.subject_id);
const strings = (entry: AuditEntry) =>
  Object.values(entry.payload).filter((value) => typeof value === "string");

/** 1. Any signature in the log gives away the key that made it. */
function fromSignatures(entries: AuditEntry[]): Map<string, string[]> {
  return new Map(
    ofType(entries, "report.received").map((entry) => [
      entry.subject_id,
      strings(entry).flatMap((value) =>
        recoverDeviceIds(String(entry.payload["payload_sha256"]), value),
      ),
    ]),
  );
}

interface ExportedReport {
  report_id: string;
  pu_id: string;
  captured_at: string;
  text_en: string | null;
}

/** 2. A masked export holds all of a typed payload except the device id. */
function fromExport(
  entries: AuditEntry[],
  exported: ExportedReport[],
): Map<string, string[]> {
  const found = new Map<string, string[]>();
  for (const entry of ofType(entries, "report.received")) {
    const row = exported.find((item) => item.report_id === entry.subject_id);
    if (!row) continue;
    for (const device of deviceNames(entries))
      for (const hint of HINTS) {
        const guess = canonicalJson({
          v: 1,
          report_id: row.report_id,
          device_id: device,
          pu_id: row.pu_id,
          captured_at: row.captured_at,
          input_mode: "text",
          language_hint: hint,
          text: row.text_en,
          audio_sha256: null,
          audio_mime: null,
        });
        if (sha256(guess) === entry.payload["payload_sha256"])
          found.set(entry.subject_id, [device]);
      }
  }
  return found;
}

/**
 * 3. The log alone. After a recording is deleted the log holds its hash, and
 * the report id holds the capture time. The polling units are public.
 */
function fromDeletedAudio(
  entries: AuditEntry[],
  units: string[],
): Map<string, string[]> {
  const received = new Map(
    ofType(entries, "report.received").map((entry) => [
      entry.subject_id,
      entry.payload["payload_sha256"],
    ]),
  );
  const found = new Map<string, string[]>();
  for (const entry of ofType(entries, "audio.deleted")) {
    const id = entry.subject_id;
    const ms = Number.parseInt(id.replaceAll("-", "").slice(0, 12), 16);
    for (const device of deviceNames(entries))
      for (const unit of units)
        for (const hint of HINTS)
          for (const mime of MIMES) {
            const guess = canonicalJson({
              v: 1,
              report_id: id,
              device_id: device,
              pu_id: unit,
              captured_at: new Date(ms).toISOString(),
              input_mode: "voice",
              language_hint: hint,
              text: null,
              audio_sha256: String(entry.payload["audio_sha256"]),
              audio_mime: mime,
            });
            if (sha256(guess) === received.get(id)) found.set(id, [device]);
          }
  }
  return found;
}

// --- The log as it was before the fix ---

/** The plain values behind the hashes, which only the database holds. */
interface Plain {
  /** The name the log uses, to the device id. */
  devices: Map<string, string>;
  /** Report id to signature. */
  signatures: Map<string, string>;
}

function inOldFormat(entry: AuditEntry, plain: Plain): AuditEntry {
  if (entry.event_type.startsWith("device."))
    return {
      ...entry,
      subject_id: plain.devices.get(entry.subject_id) ?? "",
    };
  if (entry.event_type !== "report.received") return entry;
  return {
    ...entry,
    payload: {
      payload_sha256: String(entry.payload["payload_sha256"]),
      signature: plain.signatures.get(entry.subject_id) ?? "",
      received_at: String(entry.payload["received_at"]),
    },
  };
}

async function readPlain(): Promise<Plain> {
  const devices = await ctx.pool.query<{ name: string; device_id: string }>(
    // Computed by the database, so the test does not lean on the API's code.
    // HMAC-SHA-256, written out: the key is 32 bytes and the block is 64.
    `WITH k AS (SELECT secret || decode(repeat('00', 32), 'hex') AS key FROM audit_device_key),
          pads AS (
            SELECT (SELECT string_agg(set_byte('\\x00', 0, get_byte(key, i) # 54), ''::bytea ORDER BY i)
                      FROM generate_series(0, 63) i) AS inner_pad,
                   (SELECT string_agg(set_byte('\\x00', 0, get_byte(key, i) # 92), ''::bytea ORDER BY i)
                      FROM generate_series(0, 63) i) AS outer_pad
              FROM k)
     SELECT encode(sha256(outer_pad || sha256(inner_pad || convert_to(device_id, 'UTF8'))), 'hex') AS name,
            device_id
       FROM devices, pads`,
  );
  const reports = await ctx.pool.query<{
    report_id: string;
    signature: string;
  }>("SELECT report_id, signature FROM reports");
  return {
    devices: new Map(devices.rows.map((row) => [row.name, row.device_id])),
    signatures: new Map(
      reports.rows.map((row) => [row.report_id, row.signature]),
    ),
  };
}

/** Rewrites the stored log in the old format, with a valid chain. */
async function storeOldFormat(): Promise<void> {
  const plain = await readPlain();
  const entries = await readAuditEntries(ctx.pool, 1, 1000);
  await inTransaction(ctx.pool, async (client) => {
    await client.query("ALTER TABLE audit_log DISABLE TRIGGER USER");
    let prev = ZERO_HASH;
    for (const entry of entries) {
      const old = inOldFormat(entry, plain);
      const hash = await auditEntryHash(prev, {
        seq: old.seq,
        event_type: old.event_type,
        subject_id: old.subject_id,
        payload: old.payload,
        created_at: old.created_at,
      });
      await client.query(
        `UPDATE audit_log SET subject_id = $2, payload = $3, prev_hash = $4, entry_hash = $5
          WHERE seq = $1`,
        [old.seq, old.subject_id, JSON.stringify(old.payload), prev, hash],
      );
      prev = hash;
    }
    await client.query("ALTER TABLE audit_log ENABLE TRIGGER USER");
  });
}

const publicLog = async (): Promise<AuditEntry[]> => {
  const res = await request(ctx.app)
    .get("/v1/audit/entries")
    .query({ from: 1, to: 1000 })
    .expect(200);
  return auditEntriesSchema.parse(res.body).entries;
};

describe("S4.9: the public log leads from no report to a phone", () => {
  it("each attack matches 0 of 12 reports, and each works on the old format", async () => {
    const phones = [testDevice, makeDevice(), makeDevice()];
    for (const phone of phones.slice(1)) await enrolDirectly(ctx.pool, phone);
    const units = (
      await ctx.pool.query<{ pu_id: string }>(
        "SELECT pu_id FROM polling_units ORDER BY pu_id",
      )
    ).rows.map((row) => row.pu_id);
    expect(units).toHaveLength(900);

    // Four reports from each phone: six typed, then six by voice. As in the
    // app, the report id carries the capture time.
    const sender = new Map<string, string>();
    const audio = fixture("tone.webm");
    const start = Date.now() - 600_000;
    for (let i = 0; i < 12; i += 1) {
      const phone = phones[i % 3] ?? testDevice;
      const at = start + i * 1234;
      const common = {
        report_id: uuidv7(at),
        captured_at: new Date(at).toISOString(),
        device_id: phone.deviceId,
        pu_id: units[(i * 71) % units.length] ?? "",
      };
      const voice = i >= 6;
      const payload = voice
        ? await voicePayload(audio, "audio/webm;codecs=opus", common)
        : typedPayload({
            ...common,
            text: `Materials came ${String(i)} hours late.`,
          });
      await postReport(ctx.app, payload, voice ? audio : undefined, "clip", {
        device: phone,
      }).expect(201);
      sender.set(payload.report_id, phone.deviceId);
      await dash(ctx.app)
        .post(`/v1/reports/${payload.report_id}/reviews`)
        .send({
          action: "correct",
          category: "logistics_delay",
          severity: 2,
          expected_latest_review_id: null,
        })
        .expect(201);
    }
    // The sweep skips a recording whose AI job waits, so clear the queue.
    await ctx.pool.query("DELETE FROM jobs");
    await sweepAudio({
      pool: ctx.apiPool,
      audioDir: ctx.config.audioDir,
      retentionHours: 0,
      logger: silentLogger,
    });
    const file = await dash(ctx.app)
      .post("/v1/exports")
      .send({ format: "json", masked: true })
      .expect(200);
    const exported = (JSON.parse(file.text) as { reports: ExportedReport[] })
      .reports;
    expect(exported).toHaveLength(12);

    const matched = (found: Map<string, string[]>): number =>
      [...found].filter(([id, devices]) =>
        devices.includes(sender.get(id) ?? "none"),
      ).length;
    const attack = (entries: AuditEntry[]) => {
      const export_ = fromExport(entries, exported);
      const deleted = fromDeletedAudio(entries, units);
      return {
        signatures: matched(fromSignatures(entries)),
        // Any hit counts, by whatever name the log gives the device.
        export: export_.size,
        deletedAudio: deleted.size,
      };
    };

    const entries = await publicLog();
    expect(ofType(entries, "report.received")).toHaveLength(12);
    expect(ofType(entries, "audio.deleted")).toHaveLength(6);
    const plain = await readPlain();
    expect(attack(entries.map((entry) => inOldFormat(entry, plain)))).toEqual({
      signatures: 12,
      export: 6,
      deletedAudio: 6,
    });
    expect(attack(entries)).toEqual({
      signatures: 0,
      export: 0,
      deletedAudio: 0,
    });

    // No device id anywhere in the log, and no value that repeats between two
    // reports and so groups them.
    const text = JSON.stringify(entries);
    for (const phone of phones) expect(text).not.toContain(phone.deviceId);
    const hashes = ofType(entries, "report.received").flatMap((entry) => [
      entry.payload["payload_sha256"],
      entry.payload["signature_sha256"],
    ]);
    expect(new Set(hashes).size).toBe(24);

    expect(await runTamperCheck(ctx.apiPool)).toMatchObject({ ok: true });
  }, 120_000);
});

describe("the key that names a device in the log", () => {
  it("the API role reads it and cannot change it", async () => {
    await expect(
      ctx.apiPool.query("SELECT secret FROM audit_device_key"),
    ).resolves.toMatchObject({ rowCount: 1 });
    for (const sql of [
      "UPDATE audit_device_key SET secret = secret",
      "DELETE FROM audit_device_key",
      "INSERT INTO audit_device_key (secret) VALUES (sha256('x'))",
    ])
      await expect(ctx.apiPool.query(sql)).rejects.toMatchObject({
        code: "42501", // insufficient_privilege
      });
  });

  it("a changed or missing key shows as device_not_in_log, and a restored one passes", async () => {
    await postReport(ctx.app, typedPayload()).expect(201);
    const { rows } = await ctx.pool.query<{ secret: Buffer }>(
      "SELECT secret FROM audit_device_key",
    );
    const restore = async () => {
      await ctx.pool.query("DELETE FROM audit_device_key");
      await ctx.pool.query(
        "INSERT INTO audit_device_key (secret) VALUES ($1)",
        [rows[0]?.secret],
      );
    };
    try {
      for (const sql of [
        "UPDATE audit_device_key SET secret = sha256('another key')",
        "DELETE FROM audit_device_key",
      ]) {
        await ctx.pool.query(sql);
        const report = await runTamperCheck(ctx.apiPool);
        expect(report.reports.failures.map((f) => f.test)).toEqual([
          "device_not_in_log",
        ]);
      }
    } finally {
      await restore();
    }
    expect((await runTamperCheck(ctx.apiPool)).ok).toBe(true);
  });
});

describe("a log that began before the change", () => {
  it("passes the tamper check, takes new entries, and still shows a swapped signature", async () => {
    const first = typedPayload();
    await postReport(ctx.app, first).expect(201);
    await storeOldFormat();
    const old = await publicLog();
    expect(old[0]?.subject_id).toBe(testDevice.deviceId);
    expect(old[1]?.payload).toHaveProperty("signature");

    const second = typedPayload();
    await postReport(ctx.app, second).expect(201);
    expect((await publicLog())[2]?.payload).toHaveProperty("signature_sha256");
    expect((await runTamperCheck(ctx.apiPool)).ok).toBe(true);

    for (const id of [first.report_id, second.report_id])
      await ctx.pool.query(
        "UPDATE reports SET signature = $2 WHERE report_id = $1",
        [id, makeDevice().sign(first)],
      );
    const report = await runTamperCheck(ctx.apiPool);
    const changed = report.reports.failures.filter(
      (f) => f.test === "signature_changed",
    );
    expect(changed.map((f) => f.report_id).sort()).toEqual(
      [first.report_id, second.report_id].sort(),
    );
  });

  it("gets no second entry from the backfill", async () => {
    await dash(ctx.app)
      .post(`/v1/devices/${testDevice.deviceId}/revoke`)
      .expect(200);
    await storeOldFormat();
    expect(await backfillAudit(ctx.pool)).toEqual({
      devices: 0,
      revocations: 0,
      reports: 0,
      ai_outputs: 0,
    });
  });
});
