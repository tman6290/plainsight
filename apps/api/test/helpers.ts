import {
  createHash,
  generateKeyPairSync,
  randomBytes,
  sign,
} from "node:crypto";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Express } from "express";
import pg from "pg";
import request from "supertest";
import { inject } from "vitest";
import {
  canonicalJson,
  CSRF_HEADER,
  sha256Hex,
  toBase64Url,
  uuidv7,
  type ReportPayloadV1,
} from "@plainsight/shared";
import { createApp } from "../src/app.js";
import type { Config } from "../src/config.js";
import { createLogger, type Logger } from "../src/log.js";
import {
  appendAudit,
  auditEvents,
  inTransaction,
  requireDeviceNamer,
} from "../src/services/audit.js";
import type { ReportHooks } from "../src/services/reports.js";
import {
  generateServerKey,
  registerServerKey,
  type ServerSigningKey,
} from "../src/services/serverKey.js";
import {
  createIntegrityService,
  type IntegrityService,
} from "../src/services/tamper.js";
import { SESSION_COOKIE } from "../src/services/sessions.js";

export interface TestContext {
  app: Express;
  /** The owner's connection, for the tests' own set-up and inspection. */
  pool: pg.Pool;
  /** The connection the app uses: the restricted API role. */
  apiPool: pg.Pool;
  /** The server key of this test run. resetState registers its public half. */
  serverKey: ServerSigningKey;
  integrity: IntegrityService;
  config: Config;
  logLines: string[];
  close(): Promise<void>;
}

export function createTestContext(
  overrides: Partial<Config> = {},
  hooks?: ReportHooks,
): TestContext {
  const pool = new pg.Pool({ connectionString: inject("testDatabaseUrl") });
  const apiPool = new pg.Pool({
    connectionString: inject("testApiDatabaseUrl"),
  });
  const audioDir = mkdtempSync(join(tmpdir(), "plainsight-audio-"));
  const logLines: string[] = [];
  const logger: Logger = createLogger((line) => logLines.push(line));
  const config: Config = {
    version: "0.0.0-test",
    databaseUrl: inject("testApiDatabaseUrl"),
    ownerDatabaseUrl: inject("testDatabaseUrl"),
    apiRoleSeparate: true,
    serverSigningKeyPath: "unused-in-tests",
    checkpointIntervalMinutes: 15,
    tamperCheckIntervalMinutes: 15,
    publicReadsPerMinute: 10_000,
    audioRetentionHours: 24,
    audioSweepIntervalMinutes: 5,
    corroborationWindowMinutes: 60,
    deviceStatusReadsPerMinute: 10_000,
    port: 0,
    host: "127.0.0.1",
    corsOrigins: ["http://localhost:5173", "http://localhost:5174"],
    audioDir,
    ffprobePath: "ffprobe",
    reportsPerMinute: 10_000,
    deviceReportsPerMinute: 10_000,
    enrolmentsPerMinute: 10_000,
    signInsPerMinute: 10_000,
    inviteTtlHours: 24,
    aiServiceUrl: "http://127.0.0.1:9",
    aiWorker: false,
    aiTimeoutMs: 1000,
    logRequests: true,
    ...overrides,
  };
  const integrity = createIntegrityService({ pool: apiPool, logger });
  const app = createApp({
    config,
    pool: apiPool,
    logger,
    serverKey: testServerKey,
    integrity,
    ...(hooks ? { hooks } : {}),
  });
  return {
    app,
    pool,
    apiPool,
    serverKey: testServerKey,
    integrity,
    config,
    logLines,
    async close() {
      await pool.end();
      await apiPool.end();
      rmSync(audioDir, { recursive: true, force: true });
    },
  };
}

/** The server signing key of the test run. In memory only (S8.4). */
export const testServerKey = generateServerKey();

/** A device key made for the test run. Nothing secret: it exists in memory only (S8.4). */
export interface TestDevice {
  deviceId: string;
  /** SPKI DER. */
  spki: Buffer;
  /** Signs the canonical form of a payload: raw r||s, base64url. */
  sign(payload: unknown): string;
}

export function makeDevice(): TestDevice {
  const { publicKey, privateKey } = generateKeyPairSync("ec", {
    namedCurve: "prime256v1",
  });
  const spki = publicKey.export({ format: "der", type: "spki" });
  return {
    deviceId: createHash("sha256").update(spki).digest("hex"),
    spki,
    sign: (payload) =>
      toBase64Url(
        sign("sha256", Buffer.from(canonicalJson(payload), "utf8"), {
          key: privateKey,
          dsaEncoding: "ieee-p1363",
        }),
      ),
  };
}

/** The device that files reports in most tests. resetState enrols it. */
export const testDevice = makeDevice();

export async function enrolDirectly(
  pool: pg.Pool,
  device: TestDevice,
): Promise<void> {
  // With its audit entry, as the enrolment route writes it.
  await inTransaction(pool, async (client) => {
    const inserted = await client.query<{ enrolled_at: Date }>(
      "INSERT INTO devices (device_id, public_key) VALUES ($1, $2) RETURNING enrolled_at",
      [device.deviceId, device.spki],
    );
    const row = inserted.rows[0];
    if (!row) throw new Error("device insert returned no row");
    const deviceName = await requireDeviceNamer(client);
    await appendAudit(
      client,
      auditEvents.deviceEnrolled(deviceName(device.deviceId), row.enrolled_at),
    );
  });
}

export const TEST_ORIGIN = "http://localhost:5174";

export interface TestSession {
  cookie: string;
  csrf: string;
  username: string;
}

/** A session written straight into the database, with no password involved. */
export async function openSession(
  pool: pg.Pool,
  role: "admin" | "coordinator",
  username = `${role}-01`,
): Promise<TestSession> {
  const coordinator = await pool.query<{ coordinator_id: string }>(
    `INSERT INTO coordinators (username, password_hash, role)
     VALUES ($1, '$argon2id$not-a-real-hash', $2)
     ON CONFLICT (username) DO UPDATE SET role = EXCLUDED.role
     RETURNING coordinator_id`,
    [username, role],
  );
  const value = randomBytes(32).toString("base64url");
  const csrf = randomBytes(32).toString("base64url");
  await pool.query(
    "INSERT INTO sessions (session_sha256, coordinator_id, csrf_token) VALUES ($1, $2, $3)",
    [
      createHash("sha256").update(value).digest("hex"),
      coordinator.rows[0]?.coordinator_id,
      csrf,
    ],
  );
  return { cookie: `${SESSION_COOKIE}=${value}`, csrf, username };
}

let admin: TestSession | null = null;

/** The admin session resetState opened. */
export function adminSession(): TestSession {
  if (!admin) throw new Error("call resetState first");
  return admin;
}

/** Requests as the signed-in admin. */
export function dash(app: Express) {
  const session = adminSession();
  const stateChanging = (req: request.Test) =>
    req
      .set("Cookie", session.cookie)
      .set("Origin", TEST_ORIGIN)
      .set(CSRF_HEADER, session.csrf);
  return {
    get: (url: string) => request(app).get(url).set("Cookie", session.cookie),
    post: (url: string) => stateChanging(request(app).post(url)),
    delete: (url: string) => stateChanging(request(app).delete(url)),
  };
}

/**
 * Empties the tables, the audit log included. The log refuses TRUNCATE, so
 * the owner switches that one trigger off for the length of the transaction.
 * Only a test database gets this treatment: its name must end in _test.
 */
export async function emptyTables(pool: pg.Pool): Promise<void> {
  await inTransaction(pool, async (client) => {
    await client.query(
      "ALTER TABLE audit_log DISABLE TRIGGER audit_log_no_truncate",
    );
    await client.query(
      "ALTER TABLE reviews DISABLE TRIGGER reviews_no_truncate",
    );
    await client.query(
      "TRUNCATE reviews, audit_log, receipts, checkpoints, server_keys, reports, devices, invites, sessions, coordinators RESTART IDENTITY CASCADE",
    );
    await client.query(
      "ALTER TABLE audit_log ENABLE TRIGGER audit_log_no_truncate",
    );
    await client.query(
      "ALTER TABLE reviews ENABLE TRIGGER reviews_no_truncate",
    );
  });
}

/**
 * Empties the tables and the context's audio folder, then enrols the test
 * device and opens an admin session.
 */
export async function resetState(ctx: TestContext): Promise<void> {
  await emptyTables(ctx.pool);
  await registerServerKey(ctx.pool, ctx.serverKey);
  await enrolDirectly(ctx.pool, testDevice);
  admin = await openSession(ctx.pool, "admin");
  for (const name of readdirSync(ctx.config.audioDir)) {
    rmSync(join(ctx.config.audioDir, name), { force: true });
  }
}

export function fixture(
  name: "tone.webm" | "tone.mp4" | "too-long.webm",
): Uint8Array<ArrayBuffer> {
  return new Uint8Array(readFileSync(join(inject("fixturesDir"), name)));
}

export function typedPayload(
  overrides: Partial<ReportPayloadV1> = {},
): ReportPayloadV1 {
  return {
    v: 1,
    report_id: uuidv7(),
    device_id: testDevice.deviceId,
    pu_id: "SIM-00129",
    captured_at: "2026-11-30T09:15:00Z",
    input_mode: "text",
    language_hint: "en",
    text: "Materials came two hours late. Voting started at about half past ten.",
    audio_sha256: null,
    audio_mime: null,
    ...overrides,
  };
}

export async function voicePayload(
  audio: Uint8Array<ArrayBuffer>,
  mime: string,
  overrides: Partial<ReportPayloadV1> = {},
): Promise<ReportPayloadV1> {
  return typedPayload({
    input_mode: "voice",
    language_hint: "ha",
    text: null,
    audio_sha256: await sha256Hex(audio),
    audio_mime: mime,
    ...overrides,
  });
}

/** Posts a report signed by `device`. Pass `signature` to send another one. */
export function postReport(
  app: Express,
  payload: unknown,
  audio?: Uint8Array,
  filename = "clip",
  options: { device?: TestDevice; signature?: string | null } = {},
) {
  let signature = options.signature;
  if (signature === undefined) {
    try {
      signature = (options.device ?? testDevice).sign(payload);
    } catch {
      signature = "A".repeat(86); // a payload with no canonical form
    }
  }
  const req = request(app)
    .post("/v1/reports")
    .field("payload", JSON.stringify(payload));
  if (signature !== null) req.field("signature", signature);
  if (audio)
    req.attach("audio", Buffer.from(audio), {
      filename,
      contentType: "application/octet-stream",
    });
  return req;
}

export async function reportCount(pool: pg.Pool): Promise<number> {
  const result = await pool.query<{ n: string }>(
    "SELECT count(*) AS n FROM reports",
  );
  return Number(result.rows[0]?.n ?? 0);
}
