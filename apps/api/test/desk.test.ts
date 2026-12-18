import { existsSync } from "node:fs";
import { join } from "node:path";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  CSRF_HEADER,
  deviceStatusListSchema,
  exportFileSchema,
  queueSchema,
  reportDetailSchema,
  REPORT_STATUS_PATH,
  reviewAnswerSchema,
  SIGNED_REQUEST_HEADERS,
  signedRequestBody,
  toBase64Url,
  verifySigned,
  type AiProcessResult,
  type ReportPayloadV1,
  type ReviewRequest,
} from "@plainsight/shared";
import { silentLogger } from "../src/log.js";
import { sweepAudio } from "../src/services/audioRetention.js";
import { readAuditEntries, readAuditHead } from "../src/services/audit.js";
import { signCheckpoint } from "../src/services/checkpoints.js";
import {
  csvCell,
  CSV_CHECKPOINT_COLUMNS,
  EXPORT_COLUMNS,
} from "../src/services/exportFormat.js";
import { createJobWorker } from "../src/services/jobs.js";
import { listServerKeys } from "../src/services/serverKey.js";
import { runTamperCheck } from "../src/services/tamper.js";
import {
  createTestContext,
  dash,
  enrolDirectly,
  fixture,
  makeDevice,
  openSession,
  postReport,
  reportCount,
  resetState,
  testDevice,
  TEST_ORIGIN,
  typedPayload,
  voicePayload,
  type TestContext,
  type TestDevice,
} from "./helpers.js";

// The coordinator's desk (prompt 06): review actions, the ranked queue,
// corroboration by rule, status for the observer, audio deletion and export.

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

const MODEL = { model_id: "test/model", model_version: "rev-1" };

/**
 * A fake model service. The report text steers it: "sev=3", "cat=intimidation",
 * "conf=0.5", or "abstain". Anything else is a late delivery at severity 2.
 */
function fakeTriage(text: string | null): AiProcessResult {
  const source = text ?? "";
  if (source.includes("abstain")) {
    return {
      transcript: null,
      translation_en: null,
      triage: {
        category: null,
        severity: null,
        confidence: 0.3,
        reason: "No confident suggestion.",
        abstained: true,
        ...MODEL,
      },
      timings_ms: {},
    };
  }
  return {
    transcript:
      text === null
        ? { text: "Wani ya ce a tafi gida.", language: "ha", ...MODEL }
        : null,
    translation_en:
      text === null ? { text: "Someone said to go home.", ...MODEL } : null,
    triage: {
      category: /cat=([a-z_]+)/.exec(source)?.[1] ?? "logistics_delay",
      severity: Number(/sev=(\d)/.exec(source)?.[1] ?? 2),
      confidence: Number(/conf=([\d.]+)/.exec(source)?.[1] ?? 0.9),
      reason: "A fixed sentence from the category list.",
      abstained: false,
      ...MODEL,
    },
    timings_ms: {},
  };
}

async function runAi(): Promise<void> {
  const worker = createJobWorker({
    pool: ctx.apiPool,
    ai: { process: (input) => Promise.resolve(fakeTriage(input.text)) },
    audioDir: ctx.config.audioDir,
    logger: silentLogger,
    backoffMs: [0],
  });
  while (await worker.runOnce());
}

/** Files a typed report and returns its id. */
async function file(overrides: Partial<ReportPayloadV1> = {}): Promise<string> {
  const payload = typedPayload(overrides);
  await postReport(ctx.app, payload).expect(201);
  return payload.report_id;
}

const review = (reportId: string, body: ReviewRequest) =>
  dash(ctx.app).post(`/v1/reports/${reportId}/reviews`).send(body);

const count = async (table: "reviews" | "audit_log"): Promise<number> => {
  const result = await ctx.pool.query<{ n: string }>(
    `SELECT count(*) AS n FROM ${table}`,
  );
  return Number(result.rows[0]?.n ?? 0);
};

async function queue(query = "") {
  const res = await dash(ctx.app).get(`/v1/reports${query}`).expect(200);
  return queueSchema.parse(res.body);
}

async function detail(reportId: string) {
  const res = await dash(ctx.app).get(`/v1/reports/${reportId}`).expect(200);
  return reportDetailSchema.parse(res.body);
}

describe("review actions", () => {
  it("each action writes one review row and one audit entry (S4.4)", async () => {
    const a = await file({
      text: "Card reader stopped. cat=equipment_failure sev=3",
    });
    const b = await file({ text: "People pushed out of the line." });
    const c = await file({ text: "Same thing as the first one." });
    const d = await file({ text: "Testing the app." });
    await runAi();

    const actions: [string, ReviewRequest, string][] = [
      [
        a,
        { action: "confirm", expected_latest_review_id: null },
        "review.confirmed",
      ],
      [
        b,
        {
          action: "correct",
          category: "intimidation",
          severity: 4,
          expected_latest_review_id: null,
        },
        "review.corrected",
      ],
      [
        c,
        {
          action: "merge",
          merged_into: a,
          category: "equipment_failure",
          severity: 3,
          expected_latest_review_id: null,
        },
        "review.merged",
      ],
      [
        d,
        {
          action: "reject",
          reason_code: "test_report",
          reason_note: "The observer said it was a test.",
          expected_latest_review_id: null,
        },
        "review.rejected",
      ],
    ];
    for (const [reportId, body, eventType] of actions) {
      const reviewsBefore = await count("reviews");
      const entriesBefore = await count("audit_log");
      const res = await review(reportId, body).expect(201);
      const saved = reviewAnswerSchema.parse(res.body).review;
      expect(await count("reviews")).toBe(reviewsBefore + 1);
      expect(await count("audit_log")).toBe(entriesBefore + 1);

      const head = await readAuditHead(ctx.pool);
      expect(head?.event_type).toBe(eventType);
      expect(head?.subject_id).toBe(reportId);
      expect(Object.keys(head?.payload ?? {}).sort()).toEqual([
        "review_id",
        "review_sha256",
        "reviewed_at",
        "reviewed_by",
      ]);
      expect(head?.payload["review_id"]).toBe(saved.review_id);
      // The public log names no coordinator and shows no decision (S4.9).
      const text = JSON.stringify(head);
      expect(text).not.toContain("admin-01");
      expect(text).not.toContain("intimidation");
      expect(text).not.toContain("test_report");
      expect(text).not.toContain("observer said");
    }

    const confirmed = await detail(a);
    expect(confirmed.report.status).toBe("confirmed");
    expect(confirmed.report.review).toMatchObject({
      action: "confirm",
      category: "equipment_failure",
      severity: 3,
      ai_category: "equipment_failure",
      ai_severity: 3,
      reviewed_by: "admin-01",
    });
    // A correction keeps the AI value beside the human one.
    const corrected = await detail(b);
    expect(corrected.report.review).toMatchObject({
      category: "intimidation",
      severity: 4,
      ai_category: "logistics_delay",
      ai_severity: 2,
    });
    expect(corrected.report.category).toBe("intimidation");
    expect(corrected.report.ai?.triage?.category).toBe("logistics_delay");
    expect((await detail(c)).report.review?.merged_into).toBe(a);
    expect((await detail(d)).report.status).toBe("rejected");
    // Merged and rejected reports stay on record.
    expect(await reportCount(ctx.pool)).toBe(4);

    expect((await runTamperCheck(ctx.apiPool)).ok).toBe(true);
  });

  it("a review changes no column of the report row", async () => {
    const id = await file();
    await runAi();
    const read = () =>
      ctx.pool.query("SELECT * FROM reports WHERE report_id = $1", [id]);
    const before = (await read()).rows[0];
    await review(id, {
      action: "correct",
      category: "intimidation",
      severity: 4,
      translation_text: "A better English text.",
      expected_latest_review_id: null,
    }).expect(201);
    expect((await read()).rows[0]).toEqual(before);
    const ai = await ctx.pool.query(
      "SELECT category, severity FROM ai_outputs WHERE report_id = $1",
      [id],
    );
    expect(ai.rows[0]).toEqual({ category: "logistics_delay", severity: 2 });
  });

  it("a later review supersedes an earlier one and both stay", async () => {
    const id = await file();
    await runAi();
    const first = reviewAnswerSchema.parse(
      (
        await review(id, {
          action: "confirm",
          expected_latest_review_id: null,
        }).expect(201)
      ).body,
    ).review;
    const second = reviewAnswerSchema.parse(
      (
        await review(id, {
          action: "reject",
          reason_code: "duplicate",
          expected_latest_review_id: first.review_id,
        }).expect(201)
      ).body,
    ).review;
    expect(second.supersedes).toBe(first.review_id);
    const read = await detail(id);
    expect(read.report.status).toBe("rejected");
    expect(read.reviews.map((item) => item.action)).toEqual([
      "reject",
      "confirm",
    ]);
  });

  it("refuses a decision made on a stale view (two coordinators)", async () => {
    const id = await file();
    await runAi();
    await review(id, {
      action: "confirm",
      expected_latest_review_id: null,
    }).expect(201);
    const res = await review(id, {
      action: "reject",
      reason_code: "unclear",
      expected_latest_review_id: null,
    }).expect(409);
    expect(res.body.error.code).toBe("review_conflict");
    expect(await count("reviews")).toBe(1);
  });

  it("refuses what an action cannot take, and writes nothing", async () => {
    const id = await file({ text: "abstain" });
    const other = await file();
    await runAi();
    const entries = await count("audit_log");
    const bad: [ReviewRequest | Record<string, unknown>, number, string][] = [
      // Nothing to confirm: the AI abstained.
      [
        { action: "confirm", expected_latest_review_id: null },
        409,
        "no_suggestion",
      ],
      [
        {
          action: "correct",
          category: "made_up",
          severity: 2,
          expected_latest_review_id: null,
        },
        400,
        "invalid_request",
      ],
      [
        {
          action: "correct",
          category: "intimidation",
          severity: 7,
          expected_latest_review_id: null,
        },
        400,
        "invalid_request",
      ],
      [
        {
          action: "merge",
          merged_into: id,
          category: "intimidation",
          severity: 2,
          expected_latest_review_id: null,
        },
        400,
        "invalid_request",
      ],
      [
        {
          action: "merge",
          merged_into: "019b0000-0000-7000-8000-000000000000",
          category: "intimidation",
          severity: 2,
          expected_latest_review_id: null,
        },
        400,
        "unknown_report",
      ],
      [
        { action: "reject", expected_latest_review_id: null },
        400,
        "invalid_request",
      ],
      [
        {
          action: "reject",
          reason_code: "because",
          expected_latest_review_id: null,
        },
        400,
        "invalid_request",
      ],
      // "Another reason" needs the reason in words.
      [
        {
          action: "reject",
          reason_code: "other",
          expected_latest_review_id: null,
        },
        400,
        "reason_needed",
      ],
      [
        { action: "delete", expected_latest_review_id: null },
        400,
        "invalid_request",
      ],
      [
        {
          action: "confirm",
          expected_latest_review_id: null,
          reviewer: "someone",
        },
        400,
        "invalid_request",
      ],
    ];
    for (const [body, status, code] of bad) {
      const res = await review(id, body as ReviewRequest).expect(status);
      expect(res.body.error.code).toBe(code);
    }
    // A correction that changes nothing is a confirmation.
    const same = await review(other, {
      action: "correct",
      category: "logistics_delay",
      severity: 2,
      expected_latest_review_id: null,
    }).expect(400);
    expect(same.body.error.code).toBe("nothing_corrected");
    await review("019b0000-0000-7000-8000-000000000000", {
      action: "confirm",
      expected_latest_review_id: null,
    }).expect(404);
    expect(await count("reviews")).toBe(0);
    expect(await count("audit_log")).toBe(entries);
  });

  it("needs a session and the CSRF token; a device signature opens nothing (S2.6, S3.8)", async () => {
    const id = await file();
    const body = {
      action: "reject",
      reason_code: "unclear",
      expected_latest_review_id: null,
    };
    await request(ctx.app)
      .post(`/v1/reports/${id}/reviews`)
      .send(body)
      .expect(401);
    await request(ctx.app).get(`/v1/reports/${id}`).expect(401);
    await request(ctx.app)
      .post("/v1/exports")
      .send({ format: "json" })
      .expect(401);
    const session = await openSession(
      ctx.pool,
      "coordinator",
      "coordinator-02",
    );
    await request(ctx.app)
      .post(`/v1/reports/${id}/reviews`)
      .set("Cookie", session.cookie)
      .set("Origin", TEST_ORIGIN)
      .send(body)
      .expect(403);
    await request(ctx.app)
      .post(`/v1/reports/${id}/reviews`)
      .set("Cookie", session.cookie)
      .set("Origin", "https://evil.example")
      .set(CSRF_HEADER, session.csrf)
      .send(body)
      .expect(403);
    // A coordinator, not only an admin, may review.
    await request(ctx.app)
      .post(`/v1/reports/${id}/reviews`)
      .set("Cookie", session.cookie)
      .set("Origin", TEST_ORIGIN)
      .set(CSRF_HEADER, session.csrf)
      .send(body)
      .expect(201);
    expect(await count("reviews")).toBe(1);
  });

  it("the reviews table is append-only for the API role and for the owner", async () => {
    const id = await file();
    await runAi();
    await review(id, {
      action: "confirm",
      expected_latest_review_id: null,
    }).expect(201);
    await expect(
      ctx.apiPool.query("UPDATE reviews SET severity = 0"),
    ).rejects.toThrow(/permission denied/);
    await expect(ctx.apiPool.query("DELETE FROM reviews")).rejects.toThrow(
      /permission denied/,
    );
    await expect(
      ctx.pool.query("UPDATE reviews SET severity = 0"),
    ).rejects.toThrow(/append-only/);
    await expect(ctx.pool.query("DELETE FROM reviews")).rejects.toThrow(
      /append-only/,
    );
    await expect(ctx.pool.query("TRUNCATE reviews")).rejects.toThrow(
      /append-only/,
    );
  });
});

describe("no delete (red line 7)", () => {
  it("no route deletes a report, and the API role could not", async () => {
    const id = await file();
    await runAi();
    await review(id, {
      action: "reject",
      reason_code: "unclear",
      expected_latest_review_id: null,
    }).expect(201);
    for (const path of [
      `/v1/reports/${id}`,
      `/v1/reports/${id}/reviews`,
      `/v1/reports/${id}/reviews/1`,
      `/v1/reports/${id}/audio`,
      "/v1/reports",
      "/v1/exports",
    ]) {
      const res = await dash(ctx.app).delete(path).expect(404);
      expect(res.body.error.code).toBe("not_found");
    }
    for (const method of ["put", "patch"] as const) {
      await request(ctx.app)[method](`/v1/reports/${id}`).expect(404);
    }
    expect(await reportCount(ctx.pool)).toBe(1);
    expect(await count("reviews")).toBe(1);
    await expect(ctx.apiPool.query("DELETE FROM reports")).rejects.toThrow(
      /permission denied/,
    );
    // A rejected report stays listed, marked rejected.
    const listed = await queue("?view=reviewed");
    expect(listed.reports[0]).toMatchObject({
      report_id: id,
      status: "rejected",
    });
  });
});

describe("corroboration by rule", () => {
  const at = (minutes: number, seconds = 0): string =>
    new Date(Date.UTC(2026, 10, 30, 9, minutes, seconds)).toISOString();

  it("links at the edge of the window and not one second past it", async () => {
    const first = await file({ captured_at: at(0) });
    const atEdge = await file({ captured_at: at(60) });
    const past = await file({ captured_at: at(120, 1) });
    const otherUnit = await file({ captured_at: at(10), pu_id: "SIM-00130" });
    const otherCategory = await file({
      captured_at: at(10),
      text: "cat=intimidation sev=4",
    });
    await runAi();
    const linked = async (id: string) =>
      (await detail(id)).related
        .filter((r) => r.linked)
        .map((r) => r.report_id);
    expect(await linked(first)).toEqual([atEdge]);
    // 60 minutes from `first` exactly, 60 minutes and a second from `past`.
    expect(await linked(atEdge)).toEqual([first]);
    expect(await linked(past)).toEqual([]);
    expect(await linked(otherUnit)).toEqual([]);
    expect(await linked(otherCategory)).toEqual([]);
    const listed = await queue("?view=all");
    const counts = new Map(
      listed.reports.map((r) => [r.report_id, r.linked_count]),
    );
    expect(counts.get(first)).toBe(1);
    expect(counts.get(past)).toBe(0);
    expect(listed.window_minutes).toBe(60);
    expect(listed.reports.find((r) => r.report_id === first)?.rank_reason).toBe(
      "Severity 2, 1 linked report",
    );
  });

  it("follows a review that changes a category, and merges nothing by itself", async () => {
    const a = await file({ captured_at: at(0) });
    const b = await file({
      captured_at: at(20),
      text: "cat=intimidation sev=4",
    });
    await runAi();
    expect((await detail(a)).report.linked_count).toBe(0);
    const reviews = await count("reviews");
    await review(a, {
      action: "correct",
      category: "intimidation",
      severity: 4,
      expected_latest_review_id: null,
    }).expect(201);
    const after = await detail(a);
    expect(
      after.related.filter((r) => r.linked).map((r) => r.report_id),
    ).toEqual([b]);
    // The link is a hint: the other report is untouched and unreviewed.
    expect(await count("reviews")).toBe(reviews + 1);
    expect((await detail(b)).report.status).toBe("in_review");
    // A rejected report links to nothing.
    await review(b, {
      action: "reject",
      reason_code: "unclear",
      expected_latest_review_id: null,
    }).expect(201);
    expect((await detail(a)).report.linked_count).toBe(0);
    // The same unit still offers it as a merge candidate, unlinked.
    expect((await detail(a)).related).toMatchObject([
      { report_id: b, linked: false },
    ]);
  });
});

describe("ranked queue", () => {
  it("orders by severity, doubt, links and age, and says why", async () => {
    const low = await file({ text: "sev=1", pu_id: "SIM-00201" });
    const high = await file({
      text: "sev=4 cat=intimidation",
      pu_id: "SIM-00202",
    });
    const unsure = await file({ text: "sev=3 conf=0.61", pu_id: "SIM-00203" });
    const sure = await file({ text: "sev=3", pu_id: "SIM-00204" });
    const manual = await file({ text: "abstain", pu_id: "SIM-00205" });
    const linkedA = await file({ text: "sev=1", pu_id: "SIM-00206" });
    const linkedB = await file({ text: "sev=1", pu_id: "SIM-00206" });
    await runAi();
    const done = await file({ text: "sev=4", pu_id: "SIM-00207" });
    await runAi();
    await review(done, {
      action: "confirm",
      expected_latest_review_id: null,
    }).expect(201);

    const listed = await queue("?view=all");
    expect(listed.reports.map((r) => r.report_id)).toEqual([
      high,
      manual,
      unsure,
      sure,
      linkedA,
      linkedB,
      low,
      done, // reviewed reports come last
    ]);
    const reason = (id: string) =>
      listed.reports.find((r) => r.report_id === id)?.rank_reason;
    expect(reason(high)).toBe("Severity 4");
    expect(reason(manual)).toBe("No severity yet: a person should look soon");
    expect(reason(unsure)).toBe("Severity 3, low confidence");
    expect(reason(linkedA)).toBe("Severity 1, 1 linked report");
    expect(listed.counts).toEqual({ waiting: 7, manual: 1, reviewed: 1 });

    expect((await queue()).reports).toHaveLength(7);
    expect(
      (await queue("?view=manual")).reports.map((r) => r.report_id),
    ).toEqual([manual]);
    expect(
      (await queue("?view=reviewed")).reports.map((r) => r.report_id),
    ).toEqual([done]);
    expect(
      (await queue("?view=all&category=intimidation")).reports.map(
        (r) => r.report_id,
      ),
    ).toEqual([high]);
    expect((await queue("?view=all&status=confirmed")).total).toBe(1);
    expect((await queue("?view=all&language=en")).total).toBe(8);
    expect((await queue("?view=all&language=ha")).total).toBe(0);
    const state = listed.reports[0]?.state ?? "";
    const lga = listed.reports[0]?.lga ?? "";
    const byPlace = await queue(
      `?view=all&state=${encodeURIComponent(state)}&lga=${encodeURIComponent(lga)}`,
    );
    expect(byPlace.total).toBeGreaterThan(0);
    expect(
      byPlace.reports.every((r) => r.state === state && r.lga === lga),
    ).toBe(true);
    expect(listed.filters.states).toContain(state);

    const position = await detail(manual);
    expect(position.queue).toEqual({
      position: 2,
      waiting: 7,
      next_report_id: unsure,
    });
  });

  it("sets no-store on the queue and on a report (S5.7)", async () => {
    const id = await file();
    const list = await dash(ctx.app).get("/v1/reports").expect(200);
    expect(list.headers["cache-control"]).toBe("no-store");
    const one = await dash(ctx.app).get(`/v1/reports/${id}`).expect(200);
    expect(one.headers["cache-control"]).toBe("no-store");
    expect(JSON.stringify(one.body)).not.toContain(testDevice.deviceId);
    await dash(ctx.app).get("/v1/reports/not-a-uuid").expect(404);
  });
});

/** A status request signed as a phone signs it. */
function statusRequest(
  device: TestDevice,
  overrides: {
    deviceId?: string;
    timestamp?: string;
    nonce?: string;
    path?: string;
  } = {},
) {
  const deviceId = overrides.deviceId ?? device.deviceId;
  const timestamp = overrides.timestamp ?? new Date().toISOString();
  const nonce =
    overrides.nonce ?? toBase64Url(crypto.getRandomValues(new Uint8Array(16)));
  const signature = device.sign(
    signedRequestBody(
      overrides.path ?? REPORT_STATUS_PATH,
      deviceId,
      timestamp,
      nonce,
    ),
  );
  return request(ctx.app)
    .get(REPORT_STATUS_PATH)
    .set(SIGNED_REQUEST_HEADERS.device, deviceId)
    .set(SIGNED_REQUEST_HEADERS.timestamp, timestamp)
    .set(SIGNED_REQUEST_HEADERS.nonce, nonce)
    .set(SIGNED_REQUEST_HEADERS.signature, signature);
}

describe("GET /v1/reports/status (S3.9, S3.10)", () => {
  it("returns each status of this phone's reports, with the reason code of a rejection", async () => {
    const received = await file({ text: "Still with the model." });
    const waiting = await file();
    const confirmed = await file();
    const corrected = await file();
    const merged = await file();
    const rejected = await file({ text: "Zanzibar-marker text" });
    // Every job but the first one runs.
    await ctx.pool.query(
      "UPDATE jobs SET run_after = now() + interval '1 hour' WHERE report_id = $1",
      [received],
    );
    await runAi();
    const none = { expected_latest_review_id: null };
    await review(confirmed, { action: "confirm", ...none }).expect(201);
    await review(corrected, {
      action: "correct",
      category: "intimidation",
      severity: 3,
      ...none,
    }).expect(201);
    await review(merged, {
      action: "merge",
      merged_into: confirmed,
      category: "logistics_delay",
      severity: 2,
      ...none,
    }).expect(201);
    await review(rejected, {
      action: "reject",
      reason_code: "other",
      reason_note: "Coordinator-only words",
      ...none,
    }).expect(201);

    const res = await statusRequest(testDevice).expect(200);
    expect(res.headers["cache-control"]).toBe("no-store");
    const list = deviceStatusListSchema.parse(res.body);
    const byId = new Map(list.reports.map((r) => [r.report_id, r]));
    expect(byId.get(received)).toMatchObject({
      status: "received",
      reason_code: null,
    });
    expect(byId.get(waiting)?.status).toBe("in_review");
    expect(byId.get(confirmed)?.status).toBe("confirmed");
    expect(byId.get(corrected)?.status).toBe("corrected");
    expect(byId.get(merged)?.status).toBe("merged");
    expect(byId.get(rejected)).toMatchObject({
      status: "rejected",
      reason_code: "other",
    });
    // S3.10: ids, a status and a code. No report text, no note, no category.
    const text = JSON.stringify(res.body);
    expect(text).not.toContain("Zanzibar");
    expect(text).not.toContain("Coordinator-only");
    expect(text).not.toContain("intimidation");
    expect(Object.keys(res.body.reports[0]).sort()).toEqual([
      "reason_code",
      "report_id",
      "status",
    ]);
  });

  it("refuses another device's reports", async () => {
    const other = makeDevice();
    await enrolDirectly(ctx.pool, other);
    const mine = await file();
    const theirsPayload = typedPayload({ device_id: other.deviceId });
    await postReport(ctx.app, theirsPayload, undefined, "clip", {
      device: other,
    }).expect(201);

    const own = deviceStatusListSchema.parse(
      (await statusRequest(other).expect(200)).body,
    );
    expect(own.reports.map((r) => r.report_id)).toEqual([
      theirsPayload.report_id,
    ]);
    expect(JSON.stringify(own)).not.toContain(mine);

    // Its own key with the first device's id: the signature does not verify.
    const forged = await statusRequest(other, {
      deviceId: testDevice.deviceId,
    }).expect(401);
    expect(forged.body.error.code).toBe("bad_signature");
    // A device that never enrolled.
    await statusRequest(makeDevice()).expect(401);
    // There is no way to name a report: a query fails nothing and adds nothing.
    const withQuery = await statusRequest(other)
      .query({ report_id: mine })
      .expect(200);
    expect(JSON.stringify(withQuery.body)).not.toContain(mine);
  });

  it("refuses a replayed, stale, unsigned or misdirected request", async () => {
    await file();
    const nonce = toBase64Url(crypto.getRandomValues(new Uint8Array(16)));
    await statusRequest(testDevice, { nonce }).expect(200);
    const replay = await statusRequest(testDevice, { nonce }).expect(401);
    expect(replay.body.error.code).toBe("replayed_request");

    for (const minutes of [-6, 6]) {
      const stale = await statusRequest(testDevice, {
        timestamp: new Date(Date.now() + minutes * 60_000).toISOString(),
      }).expect(401);
      expect(stale.body.error.code).toBe("stale_request");
    }
    await statusRequest(testDevice, {
      timestamp: new Date(Date.now() - 4 * 60_000).toISOString(),
    }).expect(200);

    // A signature made for another path opens nothing here.
    await statusRequest(testDevice, { path: "/v1/reports" }).expect(401);
    await request(ctx.app).get(REPORT_STATUS_PATH).expect(401);
    // A coordinator session is no device (S3.8).
    const res = await dash(ctx.app).get(REPORT_STATUS_PATH).expect(401);
    expect(res.body.error.code).toBe("bad_signature");
    // A signed report payload is no signed request.
    const payload = typedPayload();
    await request(ctx.app)
      .get(REPORT_STATUS_PATH)
      .set(SIGNED_REQUEST_HEADERS.device, testDevice.deviceId)
      .set(SIGNED_REQUEST_HEADERS.timestamp, new Date().toISOString())
      .set(SIGNED_REQUEST_HEADERS.nonce, nonce)
      .set(SIGNED_REQUEST_HEADERS.signature, testDevice.sign(payload))
      .expect(401);
  });

  it("refuses a revoked device and limits each device", async () => {
    const limited = createTestContext({ deviceStatusReadsPerMinute: 2 });
    try {
      const own = ctx;
      ctx = limited;
      await statusRequest(testDevice).expect(200);
      await statusRequest(testDevice).expect(200);
      const third = await statusRequest(testDevice).expect(429);
      expect(third.body.error.code).toBe("rate_limited");
      ctx = own;
    } finally {
      await limited.close();
    }
    await dash(ctx.app)
      .post(`/v1/devices/${testDevice.deviceId}/revoke`)
      .expect(200);
    const res = await statusRequest(testDevice).expect(403);
    expect(res.body.error.code).toBe("device_revoked");
  });
});

describe("audio deletion after review (S5.4)", () => {
  const sweep = (retentionHours: number, now?: () => Date) =>
    sweepAudio({
      pool: ctx.apiPool,
      audioDir: ctx.config.audioDir,
      retentionHours,
      logger: silentLogger,
      ...(now ? { now } : {}),
    });

  async function voice(): Promise<{
    id: string;
    path: string;
    sha256: string;
  }> {
    const audio = fixture("tone.webm");
    const payload = await voicePayload(audio, "audio/webm");
    await postReport(ctx.app, payload, audio).expect(201);
    const row = await ctx.pool.query<{ audio_path: string }>(
      "SELECT audio_path FROM reports WHERE report_id = $1",
      [payload.report_id],
    );
    return {
      id: payload.report_id,
      path: join(ctx.config.audioDir, row.rows[0]?.audio_path ?? "missing"),
      sha256: payload.audio_sha256 ?? "",
    };
  }

  it("the file leaves the disk after review and the window, with an audit entry", async () => {
    const report = await voice();
    await runAi();
    expect(existsSync(report.path)).toBe(true);

    // Not before a review.
    expect(await sweep(0)).toBe(0);
    await review(report.id, {
      action: "confirm",
      expected_latest_review_id: null,
    }).expect(201);
    // Not before the window has passed.
    expect(await sweep(24)).toBe(0);
    expect(existsSync(report.path)).toBe(true);

    const entries = await count("audit_log");
    const later = () => new Date(Date.now() + 25 * 3_600_000);
    expect(await sweep(24, later)).toBe(1);
    expect(existsSync(report.path)).toBe(false);

    const row = await ctx.pool.query<{
      audio_path: string | null;
      audio_sha256: string;
    }>("SELECT audio_path, audio_sha256 FROM reports WHERE report_id = $1", [
      report.id,
    ]);
    // The path goes. The hash is part of what the observer signed and stays.
    expect(row.rows[0]).toEqual({
      audio_path: null,
      audio_sha256: report.sha256,
    });
    expect(await count("audit_log")).toBe(entries + 1);
    const head = await readAuditHead(ctx.pool);
    expect(head).toMatchObject({
      event_type: "audio.deleted",
      subject_id: report.id,
      payload: { audio_sha256: report.sha256 },
    });
    expect(Object.keys(head?.payload ?? {}).sort()).toEqual([
      "audio_sha256",
      "deleted_at",
    ]);

    // A second sweep finds nothing and writes nothing.
    expect(await sweep(0)).toBe(0);
    expect(await count("audit_log")).toBe(entries + 1);

    const shown = await detail(report.id);
    expect(shown.report).toMatchObject({
      has_audio: false,
      audio_deleted: true,
    });
    await dash(ctx.app).get(`/v1/reports/${report.id}/audio`).expect(404);
    // The signed record still matches (prompt 05's check).
    expect((await runTamperCheck(ctx.apiPool)).ok).toBe(true);
  });

  it("a retention of 0 deletes at the next sweep, and a job in flight keeps its file", async () => {
    const report = await voice();
    await review(report.id, {
      action: "reject",
      reason_code: "test_report",
      expected_latest_review_id: null,
    }).expect(201);
    // The AI job has not run yet: the model still needs the file.
    expect(await sweep(0)).toBe(0);
    expect(existsSync(report.path)).toBe(true);
    await runAi();
    expect(await sweep(0)).toBe(1);
    expect(existsSync(report.path)).toBe(false);
  });

  it("two reports with the same recording share a file, which goes with the last", async () => {
    const first = await voice();
    const second = await voice();
    expect(second.path).toBe(first.path);
    await runAi();
    await review(first.id, {
      action: "confirm",
      expected_latest_review_id: null,
    }).expect(201);
    expect(await sweep(0)).toBe(1);
    expect(existsSync(first.path)).toBe(true);
    await dash(ctx.app).get(`/v1/reports/${second.id}/audio`).expect(200);
    await review(second.id, {
      action: "confirm",
      expected_latest_review_id: null,
    }).expect(201);
    expect(await sweep(0)).toBe(1);
    expect(existsSync(first.path)).toBe(false);
  });

  it("the sweep's log line carries a count and no path or id (S5.6)", async () => {
    const lines: string[] = [];
    const report = await voice();
    await runAi();
    await review(report.id, {
      action: "confirm",
      expected_latest_review_id: null,
    }).expect(201);
    await sweepAudio({
      pool: ctx.apiPool,
      audioDir: ctx.config.audioDir,
      retentionHours: 0,
      logger: {
        info: (event, fields) =>
          lines.push(JSON.stringify({ event, ...fields })),
        error: (event, fields) =>
          lines.push(JSON.stringify({ event, ...fields })),
      },
    });
    expect(lines).toEqual(['{"event":"audio_deleted","count":1}']);
  });
});

describe("export (S5.5)", () => {
  const NAMED = "Chief Bamidele Okonkwo-Test told people to leave the line.";

  async function seed(): Promise<{
    named: string;
    plain: string;
    open: string;
  }> {
    const named = await file({ text: NAMED });
    const plain = await file({
      text: "=cmd() Materials came late, they said.",
    });
    const open = await file({ text: "Nobody has reviewed this one." });
    await runAi();
    const none = { expected_latest_review_id: null };
    await review(named, {
      action: "correct",
      category: "intimidation",
      severity: 4,
      ...none,
    }).expect(201);
    await review(plain, { action: "confirm", ...none }).expect(201);
    await signCheckpoint(ctx.apiPool, ctx.serverKey);
    return { named, plain, open };
  }

  it("a masked JSON export shows [name], the review status and the checkpoint", async () => {
    const ids = await seed();
    const entries = await count("audit_log");
    const res = await dash(ctx.app)
      .post("/v1/exports")
      .send({ format: "json" })
      .expect(200);
    expect(res.headers["content-type"]).toMatch(/application\/json/);
    expect(res.headers["content-disposition"]).toMatch(
      /^attachment; filename="?plainsight-reviewed-\d{8}T\d{6}Z\.json"?$/,
    );
    expect(res.headers["cache-control"]).toBe("no-store");
    const exported = exportFileSchema.parse(JSON.parse(res.text));
    expect(exported.names_masked).toBe(true);
    // Reviewed reports only.
    expect(exported.reports.map((r) => r.report_id)).toEqual([
      ids.named,
      ids.plain,
    ]);
    const named = exported.reports[0];
    expect(named?.text_en).toBe("Chief [name] told people to leave the line.");
    expect(named).toMatchObject({
      category: "intimidation",
      severity: 4,
      review_status: "corrected",
      pu_id: "SIM-00129",
      language: "en",
      corroboration_count: 0,
    });
    expect(res.text).not.toContain("Bamidele");

    // The hashes check against the log, and the checkpoint against the server key.
    const entry = (
      await readAuditEntries(
        ctx.pool,
        named?.audit_seq ?? 0,
        named?.audit_seq ?? 0,
      )
    )[0];
    expect(entry).toMatchObject({
      event_type: "report.received",
      subject_id: ids.named,
    });
    expect(entry?.payload["payload_sha256"]).toBe(named?.payload_sha256);
    const checkpoint = exported.checkpoint;
    expect(checkpoint).not.toBeNull();
    expect(
      checkpoint &&
        (await verifySigned(
          checkpoint.checkpoint,
          checkpoint.server_key_id,
          checkpoint.signature,
          await listServerKeys(ctx.pool),
        )),
    ).toBe(true);

    // One audit entry: who (a row id), how many, the file's hash. No row of the file.
    expect(await count("audit_log")).toBe(entries + 1);
    const head = await readAuditHead(ctx.pool);
    expect(head).toMatchObject({
      event_type: "export.created",
      subject_id: res.headers["x-export-sha256"],
      payload: { format: "json", masked: true, report_count: 2 },
    });
    expect(typeof head?.payload["exported_by"]).toBe("number");
    expect(JSON.stringify(head)).not.toContain("admin-01");
  });

  it("the export schema holds no identity field", async () => {
    await seed();
    const res = await dash(ctx.app)
      .post("/v1/exports")
      .send({ format: "json" })
      .expect(200);
    const exported = JSON.parse(res.text) as {
      reports: Record<string, unknown>[];
    };
    const allowed = [
      "audit_seq",
      "captured_at",
      "category",
      "corroboration_count",
      "language",
      "lga",
      "payload_sha256",
      "pu_id",
      "received_at",
      "report_id",
      "review_status",
      "severity",
      "state",
      "text_en",
    ];
    for (const row of exported.reports)
      expect(Object.keys(row).sort()).toEqual(allowed);
    expect([...EXPORT_COLUMNS].sort()).toEqual(allowed);
    const forbidden =
      /device|review(er|ed_by)|coordinator|username|signature$|audio|name$|phone|email|ip_|user_agent|lat|lon|gps/i;
    for (const column of [...EXPORT_COLUMNS, ...CSV_CHECKPOINT_COLUMNS])
      if (column !== "names_masked" && column !== "checkpoint_signature")
        expect(column).not.toMatch(forbidden);
    expect(res.text).not.toContain(testDevice.deviceId);
    expect(res.text).not.toContain("admin-01");
  });

  it("a CSV export has the same columns, the checkpoint in each row, and no live formula", async () => {
    await seed();
    const res = await dash(ctx.app)
      .post("/v1/exports")
      .send({ format: "csv" })
      .expect(200);
    expect(res.headers["content-type"]).toMatch(/text\/csv/);
    const lines = res.text.trimEnd().split("\r\n");
    expect(lines[0]).toBe(
      [...EXPORT_COLUMNS, ...CSV_CHECKPOINT_COLUMNS].join(","),
    );
    expect(lines).toHaveLength(3);
    expect(lines[1]).toContain("Chief [name] told people to leave the line.");
    expect(lines[1]).toContain(",corrected,");
    // Report text that starts like a formula is defused and quoted.
    expect(lines[2]).toContain('"\'=cmd() Materials came late, they said."');
    expect(res.text).not.toContain("Bamidele");
    expect(csvCell("-1+1")).toBe("'-1+1");
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell(-1)).toBe("-1");
    expect(csvCell(null)).toBe("");
  });

  it("an unmasked export needs the admin role and is logged as unmasked", async () => {
    await seed();
    const session = await openSession(
      ctx.pool,
      "coordinator",
      "coordinator-02",
    );
    const as = (body: object) =>
      request(ctx.app)
        .post("/v1/exports")
        .set("Cookie", session.cookie)
        .set("Origin", TEST_ORIGIN)
        .set(CSRF_HEADER, session.csrf)
        .send(body);
    const entries = await count("audit_log");
    const refused = await as({ format: "json", masked: false }).expect(403);
    expect(refused.body.error.code).toBe("admin_only");
    expect(await count("audit_log")).toBe(entries);
    // A coordinator exports masked data.
    const masked = await as({ format: "json" }).expect(200);
    expect(masked.text).not.toContain("Bamidele");

    const res = await dash(ctx.app)
      .post("/v1/exports")
      .send({ format: "json", masked: false })
      .expect(200);
    expect(res.text).toContain(NAMED);
    expect(exportFileSchema.parse(JSON.parse(res.text)).names_masked).toBe(
      false,
    );
    expect((await readAuditHead(ctx.pool))?.payload).toMatchObject({
      masked: false,
      report_count: 2,
    });
    for (const body of [
      { format: "xml" },
      { format: "json", device_id: true },
      {},
    ]) {
      const bad = await dash(ctx.app)
        .post("/v1/exports")
        .send(body)
        .expect(400);
      expect(bad.body.error.code).toBe("invalid_request");
    }
  });
});

describe("tamper check: reviews", () => {
  async function reviewed(): Promise<string> {
    const id = await file();
    await runAi();
    await review(id, {
      action: "confirm",
      expected_latest_review_id: null,
    }).expect(201);
    return id;
  }
  /** An edit behind the API, by someone who can switch the trigger off. */
  async function behind(sql: string, values: unknown[] = []): Promise<void> {
    const client = await ctx.pool.connect();
    try {
      await client.query("BEGIN");
      await client.query(
        "ALTER TABLE reviews DISABLE TRIGGER reviews_no_update_or_delete",
      );
      await client.query(sql, values);
      await client.query(
        "ALTER TABLE reviews ENABLE TRIGGER reviews_no_update_or_delete",
      );
      await client.query("COMMIT");
    } finally {
      client.release();
    }
  }

  it("flags a review edited behind the API", async () => {
    const id = await reviewed();
    expect((await runTamperCheck(ctx.apiPool)).ok).toBe(true);
    await behind("UPDATE reviews SET severity = 0 WHERE report_id = $1", [id]);
    const result = await runTamperCheck(ctx.apiPool);
    expect(result.ok).toBe(false);
    expect(result.reports.failures).toMatchObject([
      {
        kind: "review",
        report_id: id,
        test: "review_changed",
        field: "review 1",
      },
    ]);
    expect(result.reports.failures[0]?.audit_seq).not.toBeNull();
  });

  it("flags a review planted with no log entry, and one removed", async () => {
    const id = await reviewed();
    await ctx.pool.query(
      `INSERT INTO reviews (report_id, coordinator_id, action, reason_code, created_at)
       SELECT $1, coordinator_id, 'reject', 'unclear', now() FROM coordinators LIMIT 1`,
      [id],
    );
    const planted = await runTamperCheck(ctx.apiPool);
    expect(planted.reports.failures).toMatchObject([
      { kind: "review", report_id: id, test: "review_no_log_entry" },
    ]);
    await behind("DELETE FROM reviews");
    const removed = await runTamperCheck(ctx.apiPool);
    expect(removed.reports.failures).toMatchObject([
      {
        kind: "log_entry",
        report_id: id,
        test: "review_missing",
        field: "review 1",
      },
    ]);
  });
});
