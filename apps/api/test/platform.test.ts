import { readFileSync } from "node:fs";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  decodePollingUnits,
  healthSchema,
  pollingUnitListSchema,
} from "@plainsight/shared";
import { MIGRATIONS_DIR, POLLING_UNITS_CSV } from "../src/config.js";
import { runMigrations } from "../src/db/migrate.js";
import { parsePollingUnitsCsv } from "../src/db/seed.js";
import {
  createTestContext,
  dash,
  resetState,
  fixture,
  postReport,
  typedPayload,
  voicePayload,
  type TestContext,
} from "./helpers.js";

let ctx: TestContext;

beforeAll(() => {
  ctx = createTestContext();
});
afterAll(async () => {
  await ctx.close();
});
beforeEach(async () => {
  await resetState(ctx);
  ctx.logLines.length = 0;
});

describe("GET /v1/health", () => {
  it("matches the organisers' template", async () => {
    const res = await request(ctx.app).get("/v1/health").expect(200);
    expect(healthSchema.parse(res.body)).toEqual({
      status: "ok",
      version: "0.0.0-test",
    });
  });
});

describe("GET /v1/polling-units", () => {
  it("returns the 900 fictional units as compact JSON with an ETag", async () => {
    const res = await request(ctx.app).get("/v1/polling-units").expect(200);
    const units = decodePollingUnits(pollingUnitListSchema.parse(res.body));
    expect(units).toHaveLength(900);
    expect(units.every((unit) => /^SIM-\d{5}$/.test(unit.pu_id))).toBe(true);
    expect(Object.keys(units[0] ?? {})).toEqual([
      "pu_id",
      "zone",
      "state",
      "lga",
      "ward",
      "settlement",
      "network_coverage",
    ]);
    expect(res.headers.etag).toMatch(/^"[0-9a-f]{32}"$/);

    await request(ctx.app)
      .get("/v1/polling-units")
      .set("If-None-Match", res.headers.etag as string)
      .expect(304);
  });
});

describe("seed and migrations", () => {
  it("reads 900 rows from the organisers' CSV and only the seven columns the app uses", () => {
    const units = parsePollingUnitsCsv(readFileSync(POLLING_UNITS_CSV, "utf8"));
    expect(units).toHaveLength(900);
    expect(Object.keys(units[0] ?? {})).not.toContain("registered_voters");
    expect(units.every((unit) => !unit.network_coverage.includes("\r"))).toBe(
      true,
    );
  });

  it("applies each migration once", async () => {
    const again = await runMigrations(ctx.pool, MIGRATIONS_DIR);
    expect(again.applied).toEqual([]);
    expect(again.skipped.length).toBeGreaterThanOrEqual(1);
  });
});

describe("S5.1: the schema holds no observer identity", () => {
  // The full column list. A new column fails this test until someone adds it
  // here on purpose, after checking it against docs/RED_LINES.md.
  const allowed: Record<string, string[]> = {
    audit_log: [
      "seq",
      "prev_hash",
      "entry_hash",
      "event_type",
      "subject_id",
      "payload",
      "created_at",
    ],
    audit_device_key: ["only_row", "secret"],
    ai_outputs: [
      "report_id",
      "transcript_text",
      "transcript_language",
      "transcript_model_id",
      "transcript_model_version",
      "translation_text",
      "translation_model_id",
      "translation_model_version",
      "category",
      "severity",
      "confidence",
      "reason",
      "triage_model_id",
      "triage_model_version",
      "abstained",
      "timings_ms",
      "created_at",
    ],
    jobs: [
      "job_id",
      "report_id",
      "state",
      "attempts",
      "max_attempts",
      "run_after",
      "started_at",
      "finished_at",
      "last_error",
      "created_at",
    ],
    checkpoints: [
      "seq",
      "head_hash",
      "issued_at",
      "server_key_id",
      "signature",
    ],
    reviews: [
      "review_id",
      "report_id",
      "coordinator_id",
      "action",
      "category",
      "severity",
      "ai_category",
      "ai_severity",
      "translation_text",
      "merged_into",
      "reason_code",
      "reason_note",
      "supersedes",
      "created_at",
    ],
    receipts: [
      "report_id",
      "audit_seq",
      "receipt_canonical",
      "server_key_id",
      "signature",
    ],
    server_keys: ["server_key_id", "public_key", "first_seen_at"],
    coordinators: [
      "coordinator_id",
      "username",
      "password_hash",
      "role",
      "created_at",
    ],
    devices: [
      "device_id",
      "public_key",
      "enrolled_at",
      "revoked_at",
      "revoked_by",
    ],
    invites: [
      "invite_id",
      "code_sha256",
      "created_by",
      "created_at",
      "expires_at",
      "used_at",
    ],
    polling_units: [
      "pu_id",
      "zone",
      "state",
      "lga",
      "ward",
      "settlement",
      "network_coverage",
    ],
    reports: [
      "report_id",
      "device_id",
      "pu_id",
      "captured_at",
      "received_at",
      "input_mode",
      "language_hint",
      "text",
      "audio_sha256",
      "audio_mime",
      "audio_path",
      "payload_canonical",
      "payload_sha256",
      "signature",
      "status",
    ],
    schema_migrations: ["name", "sha256", "applied_at"],
    sessions: [
      "session_sha256",
      "coordinator_id",
      "csrf_token",
      "created_at",
      "last_seen_at",
    ],
  };
  const forbidden =
    /(^|_)(name|first_name|last_name|surname|phone|msisdn|email|ip|ip_address|addr|address|user_agent|ua|lat|latitude|lon|lng|longitude|gps|geo|location|coordinates?)($|_)/;

  it("matches the allowed column list exactly", async () => {
    const result = await ctx.pool.query<{
      table_name: string;
      column_name: string;
    }>(
      `SELECT table_name, column_name FROM information_schema.columns
        WHERE table_schema = 'public' ORDER BY table_name, ordinal_position`,
    );
    const actual: Record<string, string[]> = {};
    for (const row of result.rows)
      (actual[row.table_name] ??= []).push(row.column_name);
    expect(actual).toEqual(allowed);
  });

  it("has no column named after a person, an address or a position", async () => {
    const result = await ctx.pool.query<{
      table_name: string;
      column_name: string;
    }>(
      `SELECT table_name, column_name FROM information_schema.columns WHERE table_schema = 'public'`,
    );
    const hits = result.rows
      .filter(
        (row) =>
          !(
            row.table_name === "schema_migrations" && row.column_name === "name"
          ),
      )
      .filter((row) => forbidden.test(row.column_name));
    expect(hits).toEqual([]);
  });
});

describe("S3.6: CORS", () => {
  it("allows the two configured front-end origins and no other", async () => {
    const ok = await request(ctx.app)
      .get("/v1/health")
      .set("Origin", "http://localhost:5173");
    expect(ok.headers["access-control-allow-origin"]).toBe(
      "http://localhost:5173",
    );
    const other = await request(ctx.app)
      .get("/v1/health")
      .set("Origin", "https://evil.example");
    expect(other.headers["access-control-allow-origin"]).toBeUndefined();
  });
});

describe("S3.7: errors", () => {
  it("uses the house format for an unknown route", async () => {
    const res = await request(ctx.app).get("/v1/nope").expect(404);
    expect(res.body).toEqual({
      error: { code: "not_found", message: "No such route." },
    });
  });

  it("hides the cause of a server fault", async () => {
    const broken = createTestContext({ databaseUrl: "unused" });
    await broken.apiPool.end(); // every query the app makes now fails
    await broken.pool.end();
    const res = await dash(broken.app).get("/v1/reports").expect(500);
    expect(res.body).toEqual({
      error: { code: "internal_error", message: "Something went wrong." },
    });
    expect(JSON.stringify(res.body)).not.toMatch(/pool|pg|at .*\.ts|SELECT/i);
  });

  it("sets the security headers and hides the framework", async () => {
    const res = await request(ctx.app).get("/v1/health");
    expect(res.headers["x-content-type-options"]).toBe("nosniff");
    expect(res.headers["referrer-policy"]).toBe("no-referrer");
    expect(res.headers["cross-origin-opener-policy"]).toBe("same-origin");
    expect(res.headers["content-security-policy"]).toContain(
      "default-src 'none'",
    );
    expect(res.headers["x-powered-by"]).toBeUndefined();
  });
});

describe("S5.6: logs", () => {
  it("carry no report text, no audio path or hash, no address and no report id", async () => {
    const audio = fixture("tone.webm");
    const voice = await voicePayload(audio, "audio/webm", {
      text: "Zanzibar-marker-note",
    });
    await postReport(ctx.app, voice, audio).expect(201);
    const typed = typedPayload({ text: "Quokka-marker-text" });
    await postReport(ctx.app, typed).expect(201);
    await postReport(ctx.app, { ...typed, text: "Quokka-changed" }).expect(409);
    await dash(ctx.app).get("/v1/reports").expect(200);
    await dash(ctx.app).get(`/v1/reports/${voice.report_id}/audio`).expect(200);
    await request(ctx.app).get("/v1/secret-path-marker").expect(404);

    const log = ctx.logLines.join("\n");
    expect(ctx.logLines.length).toBeGreaterThanOrEqual(6);
    expect(log).not.toMatch(/marker/i);
    expect(log).not.toContain(voice.audio_sha256);
    expect(log).not.toContain(voice.report_id);
    expect(log).not.toContain(ctx.config.audioDir);
    expect(log).not.toMatch(/127\.0\.0\.1|::1|::ffff/);
    expect(log).toContain('"route":"/v1/reports/:id/audio"');
    for (const line of ctx.logLines) {
      expect(Object.keys(JSON.parse(line) as object).sort()).toEqual(
        ["event", "level", "method", "ms", "route", "status", "t"].sort(),
      );
    }
  });
});
