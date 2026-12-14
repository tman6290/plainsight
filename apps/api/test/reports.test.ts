import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  canonicalJson,
  reportAckSchema,
  queueSchema,
  sha256Hex,
  utf8Bytes,
} from "@plainsight/shared";
import { HttpError } from "../src/http/errors.js";
import {
  createTestContext,
  dash,
  resetState,
  fixture,
  postReport,
  reportCount,
  testDevice,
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

describe("POST /v1/reports: creation", () => {
  it("stores a typed report with its canonical payload and hash", async () => {
    const payload = typedPayload();
    const res = await postReport(ctx.app, payload).expect(201);
    const ack = reportAckSchema.parse(res.body);
    expect(ack.report.report_id).toBe(payload.report_id);
    expect(ack.report.status).toBe("received");

    const row = await ctx.pool.query(
      "SELECT payload_canonical, payload_sha256, text, device_id, signature, audio_path FROM reports WHERE report_id = $1",
      [payload.report_id],
    );
    expect(row.rows[0]).toMatchObject({
      payload_canonical: canonicalJson(payload),
      payload_sha256: await sha256Hex(utf8Bytes(canonicalJson(payload))),
      text: payload.text,
      device_id: testDevice.deviceId,
      signature: expect.stringMatching(/^[A-Za-z0-9_-]{86}$/),
      audio_path: null,
    });
    expect(ack.report.payload_sha256).toBe(row.rows[0].payload_sha256);
  });

  it("stores a WebM voice report under the audio hash", async () => {
    const audio = fixture("tone.webm");
    const payload = await voicePayload(audio, "audio/webm;codecs=opus");
    await postReport(ctx.app, payload, audio).expect(201);
    expect(readdirSync(ctx.config.audioDir)).toEqual([
      `${payload.audio_sha256}.webm`,
    ]);
  });

  it("stores an MP4 voice report, the format Safari records", async () => {
    const audio = fixture("tone.mp4");
    const payload = await voicePayload(audio, "audio/mp4");
    await postReport(ctx.app, payload, audio).expect(201);
    expect(
      existsSync(join(ctx.config.audioDir, `${payload.audio_sha256}.mp4`)),
    ).toBe(true);
  });

  it("takes the received time from the server clock", async () => {
    const payload = typedPayload({ captured_at: "2020-01-01T00:00:00Z" });
    const res = await postReport(ctx.app, payload).expect(201);
    const received = Date.parse(
      reportAckSchema.parse(res.body).report.received_at,
    );
    expect(Math.abs(Date.now() - received)).toBeLessThan(60_000);
  });
});

describe("POST /v1/reports: the duplicate rule", () => {
  it("returns the stored report for the same id and payload, and keeps one row", async () => {
    const payload = typedPayload();
    const first = await postReport(ctx.app, payload).expect(201);
    const second = await postReport(ctx.app, payload).expect(200);
    expect(second.body).toEqual(first.body);
    expect(await reportCount(ctx.pool)).toBe(1);
  });

  it("treats a different key order as the same payload", async () => {
    const payload = typedPayload();
    await postReport(ctx.app, payload).expect(201);
    const reordered = Object.fromEntries(Object.entries(payload).reverse());
    await postReport(ctx.app, reordered).expect(200);
    expect(await reportCount(ctx.pool)).toBe(1);
  });

  it("repeats a voice upload safely", async () => {
    const audio = fixture("tone.webm");
    const payload = await voicePayload(audio, "audio/webm");
    await postReport(ctx.app, payload, audio).expect(201);
    await postReport(ctx.app, payload, audio).expect(200);
    expect(await reportCount(ctx.pool)).toBe(1);
  });

  it("refuses the same id with a changed payload with 409 and keeps the original", async () => {
    const payload = typedPayload();
    await postReport(ctx.app, payload).expect(201);
    const res = await postReport(ctx.app, {
      ...payload,
      text: "A different story.",
    }).expect(409);
    expect(res.body).toEqual({
      error: { code: "report_conflict", message: expect.any(String) },
    });
    const rows = await ctx.pool.query("SELECT text FROM reports");
    expect(rows.rows).toEqual([{ text: payload.text }]);
  });

  it("stores one row when two uploads of one id race", async () => {
    const payload = typedPayload();
    const results = await Promise.all([
      postReport(ctx.app, payload),
      postReport(ctx.app, payload),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 201]);
    expect(await reportCount(ctx.pool)).toBe(1);
  });
});

describe("POST /v1/reports: audio checks", () => {
  it("refuses audio that does not match the hash in the payload", async () => {
    const audio = fixture("tone.webm");
    const payload = await voicePayload(audio, "audio/webm", {
      audio_sha256: "0".repeat(64),
    });
    const res = await postReport(ctx.app, payload, audio).expect(400);
    expect(res.body.error.code).toBe("audio_hash_mismatch");
    expect(await reportCount(ctx.pool)).toBe(0);
    expect(readdirSync(ctx.config.audioDir)).toEqual([]);
  });

  it("refuses a file whose first bytes do not match the stated type (S3.4)", async () => {
    const webm = fixture("tone.webm");
    const asMp4 = await postReport(
      ctx.app,
      await voicePayload(webm, "audio/mp4"),
      webm,
    ).expect(415);
    expect(asMp4.body.error.code).toBe("unsupported_audio");

    const text = new Uint8Array(
      Buffer.from("<script>alert(1)</script> not audio at all"),
    );
    const res = await postReport(
      ctx.app,
      await voicePayload(text, "audio/webm"),
      text,
    ).expect(415);
    expect(res.body.error.code).toBe("unsupported_audio");
    expect(readdirSync(ctx.config.audioDir)).toEqual([]);
  });

  it("refuses a file with the right first bytes and no audio inside", async () => {
    const fake = new Uint8Array(64);
    fake.set([0x1a, 0x45, 0xdf, 0xa3]);
    const res = await postReport(
      ctx.app,
      await voicePayload(fake, "audio/webm"),
      fake,
    ).expect(400);
    expect(res.body.error.code).toBe("invalid_audio");
    expect(readdirSync(ctx.config.audioDir)).toEqual([]);
  });

  it("refuses a recording longer than 2 minutes (S3.3)", async () => {
    const audio = fixture("too-long.webm");
    const res = await postReport(
      ctx.app,
      await voicePayload(audio, "audio/webm"),
      audio,
    ).expect(400);
    expect(res.body.error.code).toBe("audio_too_long");
    expect(await reportCount(ctx.pool)).toBe(0);
    expect(readdirSync(ctx.config.audioDir)).toEqual([]);
  });

  it("refuses an upload over 5 MB (S3.3)", async () => {
    const big = new Uint8Array(5 * 1024 * 1024 + 1);
    big.set([0x1a, 0x45, 0xdf, 0xa3]);
    const res = await postReport(
      ctx.app,
      await voicePayload(big, "audio/webm"),
      big,
    ).expect(413);
    expect(res.body.error.code).toBe("audio_too_large");
  });

  it("refuses a voice payload with no file, and a file the payload does not name", async () => {
    const audio = fixture("tone.webm");
    const missing = await postReport(
      ctx.app,
      await voicePayload(audio, "audio/webm"),
    ).expect(400);
    expect(missing.body.error.code).toBe("audio_missing");
    const extra = await postReport(ctx.app, typedPayload(), audio).expect(400);
    expect(extra.body.error.code).toBe("audio_unexpected");
  });
});

describe("POST /v1/reports: validation (S3.1)", () => {
  it("refuses unknown fields, identity fields included", async () => {
    for (const extra of [
      { observer_name: "x" },
      { phone: "x" },
      { lat: 9.07, lon: 7.4 },
      { ip: "x" },
    ]) {
      const res = await postReport(ctx.app, {
        ...typedPayload(),
        ...extra,
      }).expect(400);
      expect(res.body.error.code).toBe("invalid_request");
    }
    expect(await reportCount(ctx.pool)).toBe(0);
  });

  it("refuses an unknown polling unit", async () => {
    const res = await postReport(
      ctx.app,
      typedPayload({ pu_id: "SIM-99999" }),
    ).expect(400);
    expect(res.body.error.code).toBe("unknown_polling_unit");
  });

  it("refuses a payload that is not JSON, a JSON body and an extra form field", async () => {
    const notJson = await request(ctx.app)
      .post("/v1/reports")
      .field("payload", "{nope")
      .field("signature", "A".repeat(86))
      .expect(400);
    expect(notJson.body.error.code).toBe("invalid_json");

    const json = await request(ctx.app)
      .post("/v1/reports")
      .send(typedPayload())
      .expect(415);
    expect(json.body.error.code).toBe("unsupported_media_type");

    const extraField = await request(ctx.app)
      .post("/v1/reports")
      .field("payload", JSON.stringify(typedPayload()))
      .field("signature", "A".repeat(86))
      .field("note", "x")
      .expect(400);
    expect(extraField.body.error.code).toBe("invalid_request");
  });

  it("does not echo the report text in a validation error", async () => {
    const res = await postReport(
      ctx.app,
      typedPayload({ text: "x".repeat(2001) }),
    ).expect(400);
    expect(JSON.stringify(res.body)).not.toContain("xxxx");
    expect(res.body.error.message).toContain("text");
  });

  it("caps uploads per minute", async () => {
    const limited = createTestContext({ reportsPerMinute: 2 });
    try {
      await postReport(limited.app, typedPayload()).expect(201);
      await postReport(limited.app, typedPayload()).expect(201);
      const res = await postReport(limited.app, typedPayload()).expect(429);
      expect(res.body.error.code).toBe("rate_limited");
    } finally {
      await limited.close();
    }
  });
});

describe("report hooks for later prompts", () => {
  it("stores nothing when the verify step refuses (prompt 04: signature check)", async () => {
    const guarded = createTestContext(
      {},
      {
        verify: async () => {
          throw new HttpError(
            401,
            "bad_signature",
            "The signature does not verify.",
          );
        },
      },
    );
    try {
      const audio = fixture("tone.webm");
      await postReport(
        guarded.app,
        await voicePayload(audio, "audio/webm"),
        audio,
      ).expect(401);
      expect(await reportCount(guarded.pool)).toBe(0);
      expect(readdirSync(guarded.config.audioDir)).toEqual([]);
    } finally {
      await guarded.close();
    }
  });

  it("rolls the report back when the after-insert step fails (prompt 03: job, prompt 05: audit entry)", async () => {
    let seen = 0;
    const failing = createTestContext(
      {},
      {
        afterInsert: async (client, report) => {
          const inside = await client.query(
            "SELECT 1 FROM reports WHERE report_id = $1",
            [report.report_id],
          );
          seen = inside.rowCount ?? 0;
          throw new Error("job queue down");
        },
      },
    );
    try {
      const res = await postReport(failing.app, typedPayload()).expect(500);
      expect(res.body).toEqual({
        error: { code: "internal_error", message: "Something went wrong." },
      });
      expect(seen).toBe(1);
      expect(await reportCount(failing.pool)).toBe(0);
    } finally {
      await failing.close();
    }
  });
});

describe("GET /v1/reports", () => {
  it("lists the report that waited longest first, with the polling unit's state, in pages", async () => {
    const ids: string[] = [];
    for (let i = 0; i < 3; i += 1) {
      const payload = typedPayload({ text: `Report ${i}` });
      ids.push(payload.report_id);
      await postReport(ctx.app, payload).expect(201);
    }
    const res = await dash(ctx.app).get("/v1/reports?page_size=2").expect(200);
    const list = queueSchema.parse(res.body);
    expect(list.total).toBe(3);
    expect(list.reports.map((r) => r.report_id)).toEqual([ids[0], ids[1]]);
    expect(list.reports[0]).toMatchObject({
      pu_id: "SIM-00129",
      input_mode: "text",
      has_audio: false,
    });
    expect(list.reports[0]?.state.length).toBeGreaterThan(0);
    expect(res.headers["cache-control"]).toBe("no-store");

    const page2 = queueSchema.parse(
      (await dash(ctx.app).get("/v1/reports?page_size=2&page=2")).body,
    );
    expect(page2.reports.map((r) => r.report_id)).toEqual([ids[2]]);
  });

  it("refuses a bad or unknown query (S3.1)", async () => {
    for (const query of ["page=0", "page_size=1000", "page=abc", "order=asc"]) {
      const res = await dash(ctx.app).get(`/v1/reports?${query}`).expect(400);
      expect(res.body.error.code).toBe("invalid_request");
    }
  });

  it("never returns a device id, a file path or the canonical payload", async () => {
    const audio = fixture("tone.webm");
    await postReport(
      ctx.app,
      await voicePayload(audio, "audio/webm"),
      audio,
    ).expect(201);
    const res = await dash(ctx.app).get("/v1/reports").expect(200);
    const keys = Object.keys(res.body.reports[0]);
    expect(keys).not.toContain("audio_path");
    expect(keys).not.toContain("device_id");
    expect(keys).not.toContain("payload_canonical");
  });
});

describe("GET /v1/reports/:id/audio", () => {
  it("streams the stored bytes with the audio type and nosniff", async () => {
    const audio = fixture("tone.mp4");
    const payload = await voicePayload(audio, "audio/mp4;codecs=mp4a.40.2");
    await postReport(ctx.app, payload, audio).expect(201);
    const res = await dash(ctx.app)
      .get(`/v1/reports/${payload.report_id}/audio`)
      .buffer(true)
      .parse((response, done) => {
        const chunks: Buffer[] = [];
        response.on("data", (chunk: Buffer) => chunks.push(chunk));
        response.on("end", () => done(null, Buffer.concat(chunks)));
      })
      .expect(200);
    expect(res.headers["content-type"]).toBe("audio/mp4");
    expect(res.headers["x-content-type-options"]).toBe("nosniff");
    expect(res.headers["cache-control"]).toBe("no-store");
    expect(await sha256Hex(new Uint8Array(res.body as Buffer))).toBe(
      payload.audio_sha256,
    );
  });

  it("serves a byte range, which Safari needs to play audio", async () => {
    const audio = fixture("tone.webm");
    const payload = await voicePayload(audio, "audio/webm");
    await postReport(ctx.app, payload, audio).expect(201);
    const res = await dash(ctx.app)
      .get(`/v1/reports/${payload.report_id}/audio`)
      .set("Range", "bytes=0-9")
      .expect(206);
    expect(res.headers["content-range"]).toBe(`bytes 0-9/${audio.length}`);
  });

  it("returns 404 for a typed report, an unknown id and a malformed id", async () => {
    const payload = typedPayload();
    await postReport(ctx.app, payload).expect(201);
    await dash(ctx.app)
      .get(`/v1/reports/${payload.report_id}/audio`)
      .expect(404);
    await dash(ctx.app)
      .get("/v1/reports/01937b4e-0000-7000-8000-000000000000/audio")
      .expect(404);
    await dash(ctx.app).get("/v1/reports/..%2F..%2F.env/audio").expect(404);
  });
});
