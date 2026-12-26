import { describe, expect, it } from "vitest";
import { reportPayloadV1Schema, type ReportPayloadV1 } from "./report.js";
import { UUID_V7_PATTERN, uuidv7 } from "./uuid.js";
import {
  CATEGORIES,
  LANGUAGES,
  LANGUAGE_CODES,
  SEVERITY_SCALE,
  isCategoryId,
} from "./lists.js";
import {
  decodePollingUnits,
  encodePollingUnits,
  pollingUnitListSchema,
} from "./pollingUnits.js";

const HASH = "a".repeat(64);

function voice(
  overrides: Partial<Record<keyof ReportPayloadV1, unknown>> = {},
): unknown {
  return {
    v: 1,
    report_id: uuidv7(),
    device_id: "c".repeat(64),
    pu_id: "SIM-00129",
    captured_at: "2026-12-03T09:15:00Z",
    input_mode: "voice",
    language_hint: "ha",
    text: null,
    audio_sha256: HASH,
    audio_mime: "audio/webm;codecs=opus",
    ...overrides,
  };
}

function typed(
  overrides: Partial<Record<keyof ReportPayloadV1, unknown>> = {},
): unknown {
  return voice({
    input_mode: "text",
    text: "Materials came two hours late.",
    audio_sha256: null,
    audio_mime: null,
    ...overrides,
  });
}

const ok = (value: unknown) => reportPayloadV1Schema.safeParse(value).success;

describe("report payload v1", () => {
  it("accepts a voice report and a typed report", () => {
    expect(ok(voice())).toBe(true);
    expect(ok(typed())).toBe(true);
  });

  it("accepts Safari's audio/mp4 and a voice report with a typed note", () => {
    expect(ok(voice({ audio_mime: "audio/mp4" }))).toBe(true);
    expect(
      ok(
        voice({
          audio_mime: "audio/mp4;codecs=mp4a.40.2",
          text: "Around ten.",
        }),
      ),
    ).toBe(true);
  });

  it("accepts a null language hint and each of the five codes", () => {
    expect(ok(voice({ language_hint: null }))).toBe(true);
    for (const code of LANGUAGE_CODES)
      expect(ok(voice({ language_hint: code }))).toBe(true);
    expect(ok(voice({ language_hint: "fr" }))).toBe(false);
  });

  it("rejects unknown fields, identity fields included (S3.1, S5.1)", () => {
    expect(ok({ ...(voice() as object), observer_name: "x" })).toBe(false);
    expect(ok({ ...(voice() as object), phone: "x" })).toBe(false);
    expect(ok({ ...(voice() as object), lat: 9.1, lon: 7.4 })).toBe(false);
  });

  it("rejects a wrong version, id, polling unit or time", () => {
    expect(ok(voice({ v: 2 }))).toBe(false);
    expect(ok(voice({ report_id: "not-a-uuid" }))).toBe(false);
    expect(
      ok(voice({ report_id: "6ba7b810-9dad-41d1-80b4-00c04fd430c8" })),
    ).toBe(false); // v4
    expect(ok(voice({ pu_id: "PU-1" }))).toBe(false);
    expect(ok(voice({ pu_id: "SIM-1234" }))).toBe(false);
    expect(ok(voice({ captured_at: "3 Dec 2026" }))).toBe(false);
    expect(ok(voice({ captured_at: "2026-12-03T09:15:00+01:00" }))).toBe(false);
    // A finer time can read back from the database as another millisecond and
    // set off the tamper check for good (docs/final-audit.md, finding 10).
    expect(ok(voice({ captured_at: "2026-12-03T09:15:00.1234Z" }))).toBe(false);
    expect(ok(voice({ captured_at: "2026-12-03T09:15:00.123Z" }))).toBe(true);
    // As the observer app writes it.
    expect(ok(voice({ captured_at: new Date().toISOString() }))).toBe(true);
  });

  it("rejects a voice report with no audio hash", () => {
    expect(ok(voice({ audio_sha256: null, audio_mime: null }))).toBe(false);
    expect(ok(voice({ audio_mime: null }))).toBe(false);
  });

  it("rejects a typed report with audio, or with no text", () => {
    expect(ok(typed({ audio_sha256: HASH, audio_mime: "audio/webm" }))).toBe(
      false,
    );
    expect(ok(typed({ text: null }))).toBe(false);
    expect(ok(typed({ text: "   " }))).toBe(false);
  });

  it("rejects other audio types, bad hashes and long text", () => {
    expect(ok(voice({ audio_mime: "audio/mpeg" }))).toBe(false);
    expect(ok(voice({ audio_mime: "video/mp4" }))).toBe(false);
    expect(ok(voice({ audio_sha256: "A".repeat(64) }))).toBe(false);
    expect(ok(voice({ audio_sha256: "abc" }))).toBe(false);
    expect(ok(typed({ text: "x".repeat(2001) }))).toBe(false);
    expect(ok(voice({ device_id: "not-hex" }))).toBe(false);
    expect(ok(voice({ device_id: null }))).toBe(false);
  });
});

describe("uuidv7", () => {
  it("has the version, the variant and the timestamp", () => {
    const at = Date.UTC(2026, 11, 3, 9, 15, 0);
    const id = uuidv7(at);
    expect(id).toMatch(UUID_V7_PATTERN);
    expect(parseInt(id.replaceAll("-", "").slice(0, 12), 16)).toBe(at);
  });

  it("does not repeat and sorts by time", () => {
    const ids = new Set(Array.from({ length: 2000 }, () => uuidv7()));
    expect(ids.size).toBe(2000);
    expect(uuidv7(1000) < uuidv7(2000)).toBe(true);
  });
});

describe("shared lists", () => {
  it("loads the categories and the severity scale from the JSON file", () => {
    expect(CATEGORIES.length).toBeGreaterThanOrEqual(7);
    expect(SEVERITY_SCALE.map((s) => s.level)).toEqual([0, 1, 2, 3, 4]);
    expect(isCategoryId("intimidation")).toBe(true);
    expect(isCategoryId("fraud")).toBe(false);
  });

  it("lists the five languages in the fixed order", () => {
    expect(LANGUAGES.map((l) => l.code)).toEqual([
      "ha",
      "yo",
      "ig",
      "pcm",
      "en",
    ]);
  });
});

describe("polling unit list", () => {
  it("round-trips through the compact form", () => {
    const unit = {
      pu_id: "SIM-00001",
      zone: "North Central",
      state: "Benue",
      lga: "Benue LGA-1",
      ward: "Benue L1-W1",
      settlement: "urban",
      network_coverage: "none",
    };
    const list = pollingUnitListSchema.parse(
      JSON.parse(JSON.stringify(encodePollingUnits([unit]))),
    );
    expect(decodePollingUnits(list)).toEqual([unit]);
  });
});
