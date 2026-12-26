import { generateKeyPairSync, randomBytes, sign } from "node:crypto";
import type { Express } from "express";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  canonicalJson,
  CSRF_HEADER,
  DEVICE_KEY_ALGORITHM,
  deviceIdOf,
  deviceListSchema,
  enrolResponseSchema,
  INVITE_CODE_PATTERN,
  newInvitesSchema,
  sessionSchema,
  signCanonical,
  toBase64Url,
} from "@plainsight/shared";
import { hashPassword, verifyPassword } from "../src/services/passwords.js";
import { createFailureTracker } from "../src/services/limits.js";
import { SESSION_COOKIE } from "../src/services/sessions.js";
import { runTamperCheck } from "../src/services/tamper.js";
import {
  adminSession,
  createTestContext,
  dash,
  enrolDirectly,
  makeDevice,
  openSession,
  postReport,
  reportCount,
  resetState,
  TEST_ORIGIN,
  testDevice,
  typedPayload,
  type TestContext,
  type TestSession,
} from "./helpers.js";

// Prompt 04: coordinator sign-in (S2), invites and devices (S1), signed
// reports (S4.1 to S4.3) and the wall between the two auth schemes (S3.8).

let ctx: TestContext;
// Generated per run. No password sits in the repo (S2.2, S8.4).
const password = randomBytes(18).toString("base64url");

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

async function addCoordinator(
  username: string,
  role: "admin" | "coordinator",
): Promise<void> {
  await ctx.pool.query(
    "INSERT INTO coordinators (username, password_hash, role) VALUES ($1, $2, $3)",
    [username, await hashPassword(password), role],
  );
}

function signIn(app: Express, username: string, pass: string) {
  return request(app)
    .post("/v1/session")
    .set("Origin", TEST_ORIGIN)
    .send({ username, password: pass });
}

function cookieOf(res: request.Response): string {
  const header = res.headers["set-cookie"] as unknown as string[] | undefined;
  const line = header?.find((item) => item.startsWith(`${SESSION_COOKIE}=`));
  if (!line) throw new Error("no session cookie");
  return line.split(";")[0] ?? "";
}

async function mintInvites(count = 1): Promise<string[]> {
  const res = await dash(ctx.app)
    .post("/v1/invites")
    .send({ count })
    .expect(201);
  return newInvitesSchema.parse(res.body).invites.map((invite) => invite.code);
}

function enrol(app: Express, code: string, spki: Uint8Array) {
  return request(app)
    .post("/v1/devices")
    .send({ invite_code: code, public_key: toBase64Url(spki) });
}

describe("S2.1: passwords", () => {
  it("hashes with argon2id at the OWASP minimum, a fresh salt each time", async () => {
    const first = await hashPassword(password);
    const second = await hashPassword(password);
    expect(first).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
    expect(first).not.toBe(second);
    expect(await verifyPassword(password, first)).toBe(true);
    expect(await verifyPassword(`${password}x`, first)).toBe(false);
    expect(await verifyPassword(password, "not a hash")).toBe(false);
  });
});

describe("S2.2 to S2.5: sign-in and sessions", () => {
  it("signs in, sets a __Host- cookie with the three flags, and returns a CSRF token", async () => {
    await addCoordinator("reviewer-01", "coordinator");
    const res = await signIn(ctx.app, "Reviewer-01 ", password).expect(200);
    const body = sessionSchema.parse(res.body);
    expect(body.coordinator).toEqual({
      username: "reviewer-01",
      role: "coordinator",
    });
    const header = (res.headers["set-cookie"] as unknown as string[])[0];
    expect(header).toMatch(
      /^__Host-ps_session=[A-Za-z0-9_-]{43}; Path=\/; HttpOnly; Secure; SameSite=Strict$/,
    );
    expect(res.headers["cache-control"]).toBe("no-store");

    const me = await request(ctx.app)
      .get("/v1/session")
      .set("Cookie", cookieOf(res))
      .expect(200);
    expect(sessionSchema.parse(me.body).csrf_token).toBe(body.csrf_token);
  });

  it("stores a hash of the session id, never the id", async () => {
    await addCoordinator("reviewer-01", "coordinator");
    const res = await signIn(ctx.app, "reviewer-01", password).expect(200);
    const value = cookieOf(res).split("=")[1] ?? "";
    const rows = await ctx.pool.query<{ row: string }>(
      "SELECT row_to_json(s)::text AS row FROM sessions s",
    );
    expect(rows.rows.length).toBeGreaterThan(0);
    for (const row of rows.rows) expect(row.row).not.toContain(value);
  });

  it("gives one answer for an unknown account and a wrong password (S2.3)", async () => {
    await addCoordinator("reviewer-01", "coordinator");
    const wrong = await signIn(
      ctx.app,
      "reviewer-01",
      "wrong-password-1",
    ).expect(401);
    const unknown = await signIn(
      ctx.app,
      "nobody-99",
      "wrong-password-1",
    ).expect(401);
    expect(wrong.body).toEqual(unknown.body);
    expect(wrong.body.error.code).toBe("invalid_credentials");
    expect(wrong.headers["set-cookie"]).toBeUndefined();
  });

  it("locks an account name after five failures, known or unknown, and the right password waits too (S2.3)", async () => {
    await addCoordinator("reviewer-01", "coordinator");
    const fresh = createTestContext();
    try {
      for (const name of ["reviewer-01", "nobody-99"]) {
        for (let i = 0; i < 5; i += 1)
          await signIn(fresh.app, name, "wrong-password-1").expect(401);
        const locked = await signIn(fresh.app, name, password).expect(429);
        expect(locked.body.error.code).toBe("too_many_attempts");
      }
    } finally {
      await fresh.close();
    }
  });

  it("grows the delay with each further failure (S2.3)", () => {
    let now = 0;
    const tracker = createFailureTracker(5, () => now);
    for (let i = 0; i < 4; i += 1) tracker.fail("a");
    expect(tracker.lockedFor("a")).toBe(0);
    tracker.fail("a");
    expect(tracker.lockedFor("a")).toBe(30);
    now += 30_000;
    expect(tracker.lockedFor("a")).toBe(0);
    tracker.fail("a");
    expect(tracker.lockedFor("a")).toBe(60);
    for (let i = 0; i < 10; i += 1) tracker.fail("a");
    expect(tracker.lockedFor("a")).toBe(900);
    tracker.clear("a");
    expect(tracker.lockedFor("a")).toBe(0);
  });

  it("caps sign-in attempts for the whole API (S2.3)", async () => {
    await addCoordinator("reviewer-01", "coordinator");
    const limited = createTestContext({ signInsPerMinute: 2 });
    try {
      await signIn(limited.app, "name-one", "wrong-password-1").expect(401);
      await signIn(limited.app, "name-two", "wrong-password-1").expect(401);
      await signIn(limited.app, "reviewer-01", password).expect(429);
    } finally {
      await limited.close();
    }
  });

  it("refuses a body with an unknown field (S3.1)", async () => {
    await request(ctx.app)
      .post("/v1/session")
      .set("Origin", TEST_ORIGIN)
      .send({ username: "a", password: "b", remember: true })
      .expect(400);
  });

  it("issues a new session id at each sign-in and ends the old one (S2.5)", async () => {
    await addCoordinator("reviewer-01", "coordinator");
    const first = cookieOf(await signIn(ctx.app, "reviewer-01", password));
    const again = await signIn(ctx.app, "reviewer-01", password)
      .set("Cookie", first)
      .expect(200);
    expect(cookieOf(again)).not.toBe(first);
    await request(ctx.app).get("/v1/session").set("Cookie", first).expect(401);
    await request(ctx.app)
      .get("/v1/session")
      .set("Cookie", cookieOf(again))
      .expect(200);
  });

  it("sign-out destroys the session on the server (S2.5)", async () => {
    const session = adminSession();
    const res = await dash(ctx.app).delete("/v1/session").expect(204);
    expect((res.headers["set-cookie"] as unknown as string[])[0]).toContain(
      "Max-Age=0",
    );
    await request(ctx.app)
      .get("/v1/session")
      .set("Cookie", session.cookie)
      .expect(401);
    const left = await ctx.pool.query("SELECT 1 FROM sessions");
    expect(left.rowCount).toBe(0);
  });

  it("ends a session after 30 idle minutes and after 12 hours in all (S2.5)", async () => {
    const session = adminSession();
    await ctx.pool.query(
      "UPDATE sessions SET last_seen_at = now() - interval '29 minutes'",
    );
    await dash(ctx.app).get("/v1/session").expect(200);
    await ctx.pool.query(
      "UPDATE sessions SET last_seen_at = now() - interval '31 minutes'",
    );
    const idle = await request(ctx.app)
      .get("/v1/session")
      .set("Cookie", session.cookie)
      .expect(401);
    expect(idle.body.error.code).toBe("not_signed_in");

    const long = await openSession(ctx.pool, "admin");
    await ctx.pool.query(
      "UPDATE sessions SET created_at = now() - interval '12 hours 1 minute'",
    );
    await request(ctx.app)
      .get("/v1/session")
      .set("Cookie", long.cookie)
      .expect(401);
  });
});

describe("S2.6: CSRF token and Origin check", () => {
  const post = (session: TestSession) =>
    request(ctx.app)
      .post("/v1/invites")
      .set("Cookie", session.cookie)
      .send({ count: 1 });

  it("refuses a state-changing request without the token, with a wrong token, without an Origin and from another origin", async () => {
    const session = adminSession();
    const noToken = await post(session).set("Origin", TEST_ORIGIN).expect(403);
    expect(noToken.body.error.code).toBe("bad_csrf_token");
    await post(session)
      .set("Origin", TEST_ORIGIN)
      .set(CSRF_HEADER, "x".repeat(43))
      .expect(403);
    const noOrigin = await post(session)
      .set(CSRF_HEADER, session.csrf)
      .expect(403);
    expect(noOrigin.body.error.code).toBe("bad_origin");
    await post(session)
      .set("Origin", "https://evil.example")
      .set(CSRF_HEADER, session.csrf)
      .expect(403);
    await request(ctx.app)
      .delete("/v1/session")
      .set("Cookie", session.cookie)
      .set("Origin", TEST_ORIGIN)
      .expect(403);
    const invites = await ctx.pool.query("SELECT 1 FROM invites");
    expect(invites.rowCount).toBe(0);
  });

  it("refuses a sign-in from another origin", async () => {
    await addCoordinator("reviewer-01", "coordinator");
    await request(ctx.app)
      .post("/v1/session")
      .set("Origin", "https://evil.example")
      .send({ username: "reviewer-01", password })
      .expect(403);
  });
});

describe("S2.7 and S3.8: who may open which route", () => {
  const dashboardRoutes: ["get" | "post" | "delete", string][] = [
    ["get", "/v1/session"],
    ["delete", "/v1/session"],
    ["get", "/v1/reports"],
    ["get", "/v1/reports/01937b4e-0000-7000-8000-000000000000/audio"],
    ["post", "/v1/invites"],
    ["get", "/v1/devices"],
    ["post", `/v1/devices/${"a".repeat(64)}/revoke`],
  ];

  const call = (method: "get" | "post" | "delete", url: string) => {
    const agent = request(ctx.app);
    if (method === "get") return agent.get(url);
    return method === "post" ? agent.post(url) : agent.delete(url);
  };

  it("answers 401 on each dashboard route without a session", async () => {
    for (const [method, url] of dashboardRoutes) {
      const res = await call(method, url).set("Origin", TEST_ORIGIN);
      expect([method, url, res.status]).toEqual([method, url, 401]);
      expect(res.body.error.code).toBe("not_signed_in");
    }
  });

  it("an observer's device signature opens no dashboard route", async () => {
    const payload = typedPayload();
    await postReport(ctx.app, payload).expect(201);
    const signature = testDevice.sign(payload);
    for (const [method, url] of dashboardRoutes) {
      const res = await call(method, url)
        .set("Origin", TEST_ORIGIN)
        .set("Authorization", `Signature ${signature}`)
        .set("X-Device-Id", testDevice.deviceId)
        .set("X-Signature", signature)
        .query({ device_id: testDevice.deviceId, signature });
      expect([method, url, res.status === 401 || res.status === 400]).toEqual([
        method,
        url,
        true,
      ]);
    }
  });

  it("a coordinator session files no report", async () => {
    const session = adminSession();
    const payload = typedPayload();
    const res = await request(ctx.app)
      .post("/v1/reports")
      .set("Cookie", session.cookie)
      .set("Origin", TEST_ORIGIN)
      .set(CSRF_HEADER, session.csrf)
      .field("payload", JSON.stringify(payload))
      .expect(400);
    expect(res.body.error.code).toBe("invalid_request");
    await postReport(ctx.app, payload, undefined, "clip", {
      signature: "A".repeat(86),
    })
      .set("Cookie", session.cookie)
      .expect(401);
    expect(await reportCount(ctx.pool)).toBe(0);
  });

  it("a coordinator reads reports and cannot mint invites, list devices or revoke (S2.7)", async () => {
    const reviewer = await openSession(ctx.pool, "coordinator");
    const as = (req: request.Test) =>
      req
        .set("Cookie", reviewer.cookie)
        .set("Origin", TEST_ORIGIN)
        .set(CSRF_HEADER, reviewer.csrf);
    await as(request(ctx.app).get("/v1/reports")).expect(200);
    const mint = await as(
      request(ctx.app).post("/v1/invites").send({ count: 1 }),
    ).expect(403);
    expect(mint.body.error.code).toBe("admin_only");
    await as(request(ctx.app).get("/v1/devices")).expect(403);
    await as(
      request(ctx.app).post(`/v1/devices/${testDevice.deviceId}/revoke`),
    ).expect(403);
    const device = await ctx.pool.query<{ revoked_at: Date | null }>(
      "SELECT revoked_at FROM devices",
    );
    expect(device.rows[0]?.revoked_at).toBeNull();
  });
});

describe("S1.1, S1.2, S1.7: invites", () => {
  it("mints codes of 160 random bits and stores only their hash", async () => {
    const codes = await mintInvites(5);
    expect(new Set(codes).size).toBe(5);
    for (const code of codes) expect(code).toMatch(INVITE_CODE_PATTERN);
    const rows = await ctx.pool.query<{ row: string; expires_in: number }>(
      `SELECT row_to_json(i)::text AS row,
              extract(epoch FROM expires_at - created_at)::int AS expires_in
         FROM invites i`,
    );
    expect(rows.rows).toHaveLength(5);
    for (const row of rows.rows) {
      expect(row.expires_in).toBe(24 * 3600);
      for (const code of codes) expect(row.row).not.toContain(code);
    }
  });

  it("refuses a count outside 1 to 50 and an unknown field", async () => {
    for (const body of [{ count: 0 }, { count: 51 }, { count: 1, label: "x" }])
      await dash(ctx.app).post("/v1/invites").send(body).expect(400);
  });

  it("enrols one device per invite, with the device id as the hash of the key", async () => {
    const [code = ""] = await mintInvites();
    const device = makeDevice();
    const res = await enrol(ctx.app, code, device.spki).expect(201);
    expect(enrolResponseSchema.parse(res.body).device.device_id).toBe(
      device.deviceId,
    );
    expect(await deviceIdOf(new Uint8Array(device.spki))).toBe(device.deviceId);
  });

  it("gives one answer for a used, an expired and an unknown code (S1.7)", async () => {
    const [used = "", expired = ""] = await mintInvites(2);
    await enrol(ctx.app, used, makeDevice().spki).expect(201);
    await ctx.pool.query(
      "UPDATE invites SET expires_at = now() - interval '1 second' WHERE used_at IS NULL",
    );
    const unknown = "0".repeat(32);
    const answers = [];
    for (const code of [used, expired, unknown]) {
      const res = await enrol(ctx.app, code, makeDevice().spki).expect(403);
      answers.push(res.body);
    }
    expect(answers[0]).toEqual(answers[1]);
    expect(answers[1]).toEqual(answers[2]);
    expect(answers[0].error.code).toBe("invite_invalid");
    const devices = await ctx.pool.query("SELECT 1 FROM devices");
    expect(devices.rowCount).toBe(2); // the test device and the one enrolment
  });

  it("enrols one device when two requests race for one code (S1.2)", async () => {
    for (let round = 0; round < 5; round += 1) {
      const [code = ""] = await mintInvites();
      const results = await Promise.all([
        enrol(ctx.app, code, makeDevice().spki),
        enrol(ctx.app, code, makeDevice().spki),
      ]);
      expect(results.map((res) => res.status).sort()).toEqual([201, 403]);
    }
    const devices = await ctx.pool.query("SELECT 1 FROM devices");
    expect(devices.rowCount).toBe(1 + 5);
  });

  it("refuses a key that is not ECDSA P-256, and leaves the invite unspent", async () => {
    const [code = ""] = await mintInvites();
    const p384 = generateKeyPairSync("ec", {
      namedCurve: "secp384r1",
    }).publicKey.export({ format: "der", type: "spki" });
    await enrol(ctx.app, code, p384).expect(400);
    await enrol(ctx.app, code, randomBytes(91)).expect(400);
    await request(ctx.app)
      .post("/v1/devices")
      .send({
        invite_code: code,
        public_key: toBase64Url(makeDevice().spki),
        name: "x",
      })
      .expect(400);
    // The same key twice: the second invite stays unspent.
    const [second = ""] = await mintInvites();
    const device = makeDevice();
    await enrol(ctx.app, code, device.spki).expect(201);
    await enrol(ctx.app, second, device.spki).expect(403);
    await enrol(ctx.app, second, makeDevice().spki).expect(201);
  });

  it("caps enrolment attempts (S1.7)", async () => {
    const limited = createTestContext({ enrolmentsPerMinute: 2 });
    try {
      await enrol(limited.app, "0".repeat(32), makeDevice().spki).expect(403);
      await enrol(limited.app, "0".repeat(32), makeDevice().spki).expect(403);
      const res = await enrol(
        limited.app,
        "0".repeat(32),
        makeDevice().spki,
      ).expect(429);
      expect(res.body.error.code).toBe("rate_limited");
    } finally {
      await limited.close();
    }
  });
});

describe("S1.5, S1.6: devices", () => {
  it("holds a key and timestamps for a device, and nothing that names a person", async () => {
    const columns = await ctx.pool.query<{ column_name: string }>(
      `SELECT column_name FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'devices' ORDER BY ordinal_position`,
    );
    expect(columns.rows.map((row) => row.column_name)).toEqual([
      "device_id",
      "public_key",
      "enrolled_at",
      "revoked_at",
      "revoked_by",
    ]);
    const [code = ""] = await mintInvites();
    await enrol(ctx.app, code, makeDevice().spki)
      .set("User-Agent", "TestPhone/1.0 (Observer Ada)")
      .expect(201);
    const rows = await ctx.pool.query<{ row: string }>(
      "SELECT row_to_json(d)::text AS row FROM devices d",
    );
    expect(rows.rows.map((row) => row.row).join("\n")).not.toMatch(
      /TestPhone|Ada/,
    );
    expect(ctx.logLines.join("\n")).not.toMatch(/TestPhone|Ada/);
  });

  it("lists devices with report counts for an admin", async () => {
    await postReport(ctx.app, typedPayload()).expect(201);
    const res = await dash(ctx.app).get("/v1/devices").expect(200);
    const { devices, invite_ttl_hours } = deviceListSchema.parse(res.body);
    // The dashboard shows how long a new invite lasts from this value.
    expect(invite_ttl_hours).toBe(24);
    expect(devices).toHaveLength(1);
    expect(devices[0]).toMatchObject({
      device_id: testDevice.deviceId,
      revoked_at: null,
      revoked_by: null,
      report_count: 1,
    });
  });

  it("a revoked device files nothing new, and its earlier reports stay (S1.6)", async () => {
    const before = typedPayload();
    await postReport(ctx.app, before).expect(201);
    const res = await dash(ctx.app)
      .post(`/v1/devices/${testDevice.deviceId}/revoke`)
      .expect(200);
    expect(res.body.device.revoked_by).toBe("admin-01");
    expect(res.body.device.revoked_at).not.toBeNull();

    const refused = await postReport(ctx.app, typedPayload()).expect(403);
    expect(refused.body.error.code).toBe("device_revoked");
    expect(await reportCount(ctx.pool)).toBe(1);
    const list = await dash(ctx.app).get("/v1/reports").expect(200);
    expect(list.body.reports[0].report_id).toBe(before.report_id);

    // A second revoke keeps the first record.
    const again = await dash(ctx.app)
      .post(`/v1/devices/${testDevice.deviceId}/revoke`)
      .expect(200);
    expect(again.body.device.revoked_at).toBe(res.body.device.revoked_at);
    await dash(ctx.app)
      .post(`/v1/devices/${"b".repeat(64)}/revoke`)
      .expect(404);
  });
});

describe("S4.1: signed reports", () => {
  it("stores the signature beside the canonical payload it covers", async () => {
    const payload = typedPayload();
    // ECDSA signatures differ from one signing to the next.
    const signature = testDevice.sign(payload);
    await postReport(ctx.app, payload, undefined, "clip", {
      signature,
    }).expect(201);
    const row = await ctx.pool.query<{
      device_id: string;
      signature: string;
      payload_canonical: string;
    }>("SELECT device_id, signature, payload_canonical FROM reports");
    expect(row.rows[0]).toEqual({
      device_id: testDevice.deviceId,
      signature,
      payload_canonical: canonicalJson(payload),
    });
  });

  it("refuses a tampered payload and stores nothing", async () => {
    const payload = typedPayload();
    const signature = testDevice.sign(payload);
    for (const tampered of [
      { ...payload, text: `${payload.text} Not so.` },
      { ...payload, pu_id: "SIM-00130" },
      { ...payload, captured_at: "2026-12-03T09:16:00Z" },
    ]) {
      const res = await postReport(ctx.app, tampered, undefined, "clip", {
        signature,
      }).expect(401);
      expect(res.body.error.code).toBe("bad_signature");
    }
    expect(await reportCount(ctx.pool)).toBe(0);
  });

  it("refuses a missing signature, a malformed one, a DER-encoded one and another device's", async () => {
    const payload = typedPayload();
    const post = (signature: string | null, device = testDevice) =>
      postReport(ctx.app, payload, undefined, "clip", { signature, device });
    await post(null).expect(400);
    await post("not a signature").expect(400);
    const other = makeDevice();
    await enrolDirectly(ctx.pool, other);
    await post(other.sign(payload)).expect(401);
    const { privateKey } = generateKeyPairSync("ec", {
      namedCurve: "prime256v1",
    });
    const der = sign("sha256", Buffer.from(canonicalJson(payload)), privateKey);
    await post(toBase64Url(der)).expect(400);
    expect(await reportCount(ctx.pool)).toBe(0);
  });

  it("refuses a device that never enrolled", async () => {
    const stranger = makeDevice();
    const payload = typedPayload({ device_id: stranger.deviceId });
    const res = await postReport(ctx.app, payload, undefined, "clip", {
      device: stranger,
    }).expect(401);
    expect(res.body.error.code).toBe("unknown_device");
    expect(await reportCount(ctx.pool)).toBe(0);
  });

  it("accepts a payload whose key order differs: the signature covers the canonical form", async () => {
    const payload = typedPayload();
    const signature = testDevice.sign(payload);
    const reordered = Object.fromEntries(Object.entries(payload).reverse());
    expect(JSON.stringify(reordered)).not.toBe(JSON.stringify(payload));
    await postReport(ctx.app, reordered, undefined, "clip", {
      signature,
    }).expect(201);
    const row = await ctx.pool.query<{ payload_canonical: string }>(
      "SELECT payload_canonical FROM reports",
    );
    expect(row.rows[0]?.payload_canonical).toBe(canonicalJson(payload));
  });

  it("replays the same signed report safely: one row (S4.2)", async () => {
    const payload = typedPayload();
    const first = await postReport(ctx.app, payload).expect(201);
    const replay = await postReport(ctx.app, payload).expect(200);
    expect(replay.body).toEqual(first.body);
    const changed = { ...payload, text: "Another text." };
    await postReport(ctx.app, changed).expect(409);
    expect(await reportCount(ctx.pool)).toBe(1);
  });

  it("signs with Web Crypto, as a browser does, and verifies in Node", async () => {
    const pair = await globalThis.crypto.subtle.generateKey(
      DEVICE_KEY_ALGORITHM,
      false, // not extractable, as on the phone (S1.4)
      ["sign"],
    );
    await expect(
      globalThis.crypto.subtle.exportKey("pkcs8", pair.privateKey),
    ).rejects.toThrow();
    const spki = new Uint8Array(
      await globalThis.crypto.subtle.exportKey("spki", pair.publicKey),
    );
    const [code = ""] = await mintInvites();
    const enrolled = await enrol(ctx.app, code, spki).expect(201);
    const deviceId = await deviceIdOf(spki);
    expect(enrolled.body.device.device_id).toBe(deviceId);

    const payload = typedPayload({ device_id: deviceId });
    const signature = await signCanonical(
      pair.privateKey,
      canonicalJson(payload),
    );
    expect(signature).toMatch(/^[A-Za-z0-9_-]{86}$/);
    await postReport(ctx.app, payload, undefined, "clip", { signature }).expect(
      201,
    );
    await postReport(
      ctx.app,
      { ...typedPayload({ device_id: deviceId }), text: "Changed." },
      undefined,
      "clip",
      { signature },
    ).expect(401);
  });
});

describe("S4.3: the report's time", () => {
  it("refuses a capture time more than 5 minutes ahead, allows a small skew and a late report", async () => {
    const at = (ms: number) =>
      typedPayload({ captured_at: new Date(Date.now() + ms).toISOString() });
    const future = await postReport(ctx.app, at(6 * 60_000)).expect(400);
    expect(future.body.error.code).toBe("captured_in_future");
    await postReport(ctx.app, at(4 * 60_000)).expect(201);
    const late = await postReport(ctx.app, at(-30 * 3600_000)).expect(201);
    const received = Date.parse(late.body.report.received_at as string);
    expect(Math.abs(received - Date.now())).toBeLessThan(60_000);
  });

  it("refuses a capture time finer than a millisecond", async () => {
    const at = (captured_at: string) =>
      postReport(ctx.app, typedPayload({ captured_at }));
    const fine = await at("2026-11-30T09:15:00.1239Z").expect(400);
    expect(fine.body.error.code).toBe("invalid_request");
    await at("2026-11-30T09:15:00.123Z").expect(201);
    expect((await runTamperCheck(ctx.apiPool)).ok).toBe(true);
  });
});

describe("S3.5: per-device rate limit", () => {
  it("limits one device and leaves another alone; a bad signature spends nothing", async () => {
    const limited = createTestContext({ deviceReportsPerMinute: 2 });
    try {
      const other = makeDevice();
      await enrolDirectly(limited.pool, other);
      for (let i = 0; i < 3; i += 1)
        await postReport(limited.app, typedPayload(), undefined, "clip", {
          signature: "A".repeat(86),
        }).expect(401);
      await postReport(limited.app, typedPayload()).expect(201);
      await postReport(limited.app, typedPayload()).expect(201);
      const res = await postReport(limited.app, typedPayload()).expect(429);
      expect(res.body.error.code).toBe("rate_limited");
      await postReport(
        limited.app,
        typedPayload({ device_id: other.deviceId }),
        undefined,
        "clip",
        { device: other },
      ).expect(201);
    } finally {
      await limited.close();
    }
  });
});
