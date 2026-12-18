import { describe, expect, it } from "vitest";
import {
  compareRank,
  linkedReports,
  LOW_CONFIDENCE_BELOW,
  rankOf,
  REJECT_REASONS,
  reviewRequestSchema,
  signedRequestBody,
  signedRequestV1Schema,
  type Linkable,
  type Rankable,
} from "./review.js";
import { reportPayloadV1Schema } from "./report.js";

const at = (minutes: number, seconds = 0): string =>
  new Date(Date.UTC(2026, 11, 5, 9, minutes, seconds)).toISOString();

const report = (
  id: string,
  capturedAt: string,
  overrides: Partial<Linkable> = {},
): Linkable => ({
  report_id: id,
  pu_id: "SIM-00129",
  captured_at: capturedAt,
  category: "intimidation",
  rejected: false,
  ...overrides,
});

const ids = (links: Map<string, Linkable[]>, id: string): string[] =>
  (links.get(id) ?? []).map((item) => item.report_id).sort();

describe("linkedReports: the corroboration rule", () => {
  it("links two reports exactly one window apart, and not a second more", () => {
    const links = linkedReports(
      [report("a", at(0)), report("b", at(60)), report("c", at(120, 1))],
      60,
    );
    expect(ids(links, "a")).toEqual(["b"]);
    expect(ids(links, "b")).toEqual(["a"]);
    expect(ids(links, "c")).toEqual([]);
  });

  it("needs the same polling unit and the same category", () => {
    const links = linkedReports(
      [
        report("a", at(0)),
        report("other-unit", at(5), { pu_id: "SIM-00130" }),
        report("other-category", at(5), { category: "queue_management" }),
        report("no-category", at(5), { category: null }),
        report("b", at(10)),
      ],
      60,
    );
    expect(ids(links, "a")).toEqual(["b"]);
    expect(ids(links, "other-unit")).toEqual([]);
    expect(ids(links, "other-category")).toEqual([]);
    expect(ids(links, "no-category")).toEqual([]);
  });

  it("leaves a rejected report out, and links every pair inside the window", () => {
    const links = linkedReports(
      [
        report("a", at(0)),
        report("b", at(20)),
        report("c", at(40)),
        report("gone", at(30), { rejected: true }),
      ],
      60,
    );
    expect(ids(links, "a")).toEqual(["b", "c"]);
    expect(ids(links, "b")).toEqual(["a", "c"]);
    expect(ids(links, "gone")).toEqual([]);
  });

  it("follows the configured window", () => {
    const pair = [report("a", at(0)), report("b", at(20))];
    expect(ids(linkedReports(pair, 10), "a")).toEqual([]);
    expect(ids(linkedReports(pair, 20), "a")).toEqual(["b"]);
  });
});

const rankable = (overrides: Partial<Rankable> = {}): Rankable => ({
  waiting: true,
  severity: 2,
  confidence: 0.9,
  linked: 0,
  received_at: at(0),
  ...overrides,
});

const order = (items: Record<string, Rankable>): string[] =>
  Object.entries(items)
    .map(([name, item]) => ({ name, rank: rankOf(item) }))
    .sort((a, b) => compareRank(a.rank, b.rank))
    .map((item) => item.name);

describe("rankOf: the queue's one ranking rule", () => {
  it("puts unreviewed reports first, whatever their severity", () => {
    expect(
      order({
        reviewed: rankable({ waiting: false, severity: 4 }),
        waiting: rankable({ severity: 0 }),
      }),
    ).toEqual(["waiting", "reviewed"]);
  });

  it("orders by severity, with no suggestion just under severity 4", () => {
    expect(
      order({
        two: rankable({ severity: 2 }),
        none: rankable({ severity: null, confidence: null }),
        four: rankable({ severity: 4 }),
        three: rankable({ severity: 3 }),
        zero: rankable({ severity: 0 }),
      }),
    ).toEqual(["four", "none", "three", "two", "zero"]);
  });

  it("then low confidence, then linked reports, then the longest wait", () => {
    expect(
      order({
        newer: rankable({ received_at: at(30) }),
        older: rankable({ received_at: at(10) }),
        linked: rankable({ linked: 2, received_at: at(50) }),
        unsure: rankable({
          confidence: LOW_CONFIDENCE_BELOW - 0.01,
          received_at: at(55),
        }),
      }),
    ).toEqual(["unsure", "linked", "older", "newer"]);
  });

  it("says why, in words a coordinator can read", () => {
    expect(rankOf(rankable({ severity: 4, linked: 2 })).reason).toBe(
      "Severity 4, 2 linked reports",
    );
    expect(rankOf(rankable({ severity: 1, linked: 1 })).reason).toBe(
      "Severity 1, 1 linked report",
    );
    expect(rankOf(rankable({ severity: 3, confidence: 0.6 })).reason).toBe(
      "Severity 3, low confidence",
    );
    expect(rankOf(rankable({ severity: null, confidence: 0.2 })).reason).toBe(
      "No severity yet: a person should look soon",
    );
    expect(rankOf(rankable({ confidence: LOW_CONFIDENCE_BELOW })).reason).toBe(
      "Severity 2",
    );
  });
});

describe("review requests", () => {
  it("accepts the four actions and nothing else", () => {
    const none = { expected_latest_review_id: null };
    expect(
      reviewRequestSchema.safeParse({ action: "confirm", ...none }).success,
    ).toBe(true);
    expect(
      reviewRequestSchema.safeParse({ action: "delete", ...none }).success,
    ).toBe(false);
    // Confirm takes the AI's values: it cannot carry its own.
    expect(
      reviewRequestSchema.safeParse({
        action: "confirm",
        category: "intimidation",
        ...none,
      }).success,
    ).toBe(false);
    expect(
      reviewRequestSchema.safeParse({
        action: "correct",
        category: "not_a_category",
        severity: 1,
        ...none,
      }).success,
    ).toBe(false);
    for (const reason of REJECT_REASONS)
      expect(
        reviewRequestSchema.safeParse({
          action: "reject",
          reason_code: reason.code,
          ...none,
        }).success,
      ).toBe(true);
  });
});

describe("signed request v1", () => {
  const body = signedRequestBody(
    "/v1/reports/status",
    "a".repeat(64),
    at(0),
    "A".repeat(22),
  );

  it("has a fixed shape with a purpose field", () => {
    expect(signedRequestV1Schema.parse(body)).toEqual({
      v: 1,
      purpose: "request",
      method: "GET",
      path: "/v1/reports/status",
      device_id: "a".repeat(64),
      timestamp: at(0),
      nonce: "A".repeat(22),
    });
    expect(
      signedRequestV1Schema.safeParse({ ...body, nonce: "short" }).success,
    ).toBe(false);
    expect(signedRequestV1Schema.safeParse({ ...body, extra: 1 }).success).toBe(
      false,
    );
  });

  it("can never pass for a report payload, nor a report payload for it", () => {
    expect(reportPayloadV1Schema.safeParse(body).success).toBe(false);
    expect(
      signedRequestV1Schema.safeParse({
        v: 1,
        report_id: "019b0000-0000-7000-8000-000000000000",
        device_id: "a".repeat(64),
        pu_id: "SIM-00129",
        captured_at: at(0),
        input_mode: "text",
        language_hint: "en",
        text: "x",
        audio_sha256: null,
        audio_mime: null,
      }).success,
    ).toBe(false);
  });
});
