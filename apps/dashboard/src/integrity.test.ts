import { describe, expect, it } from "vitest";
import type { IntegrityStatus, TamperReport } from "@plainsight/shared";
import {
  agoLabel,
  alertCount,
  bannerBody,
  checkpointFileName,
  checkpointJson,
  displayValue,
  entryTime,
  eventLabel,
  firstFinding,
  headline,
  pillState,
  subline,
  verdictOf,
  whenLabel,
} from "./integrity.js";

const at = (h: number, min: number, day = 2): Date =>
  new Date(2026, 11, day, h, min);

const passing: TamperReport = {
  ok: true,
  checked_at: at(11, 2).toISOString(),
  duration_ms: 12,
  chain: { ok: true, entries: 415, broken_seq: null, reason: null },
  checkpoints: { ok: true, checked: 3, bad_seq: null },
  reports: { ok: true, checked: 87, failed: 0, failures: [] },
};

const finding = {
  kind: "report" as const,
  report_id: "0194aaaaaaaaaaaaaaaa7c2e",
  audit_seq: 412,
  test: "column_changed" as const,
  field: "polling_unit_id",
  signed: "SIM-00317",
  stored: "SIM-00388",
};

const failingReports: TamperReport = {
  ...passing,
  ok: false,
  reports: { ok: false, checked: 87, failed: 1, failures: [finding] },
};

const status = (last: TamperReport | null): IntegrityStatus => ({
  last,
  check_interval_minutes: 15,
  checkpoint_interval_minutes: 60,
  checkpoint: null,
  checkpoint_count: 0,
  recent_entries: [],
});

describe("verdictOf and headline", () => {
  it("is none before the first check", () => {
    expect(verdictOf(status(null)).kind).toBe("none");
    expect(verdictOf(null).kind).toBe("none");
  });
  it("reports a passing check with the real counts", () => {
    expect(headline(verdictOf(status(passing)))).toBe(
      "Log intact. 415 entries and 87 reports checked.",
    );
  });
  it("names the stored reports that differ", () => {
    const v = verdictOf(status(failingReports));
    expect(headline(v)).toBe(
      "1 stored report differs from its signed original",
    );
    expect(bannerBody(v)).toContain("The audit chain is intact");
  });
  it("uses the plural for several reports", () => {
    const many: TamperReport = {
      ...failingReports,
      reports: { ...failingReports.reports, failed: 3 },
    };
    expect(headline(verdictOf(status(many)))).toBe(
      "3 stored reports differ from their signed originals",
    );
  });
  it("puts a broken chain first, with the reason in plain words", () => {
    const broken: TamperReport = {
      ...failingReports,
      chain: {
        ok: false,
        entries: 415,
        broken_seq: 200,
        reason: "prev_hash_mismatch",
      },
    };
    const v = verdictOf(status(broken));
    expect(headline(v)).toBe("The audit log is broken at entry #200");
    expect(bannerBody(v)).toBe(
      "This entry does not link to the entry before it.",
    );
  });
  it("reports a checkpoint that does not match the log", () => {
    const bad: TamperReport = {
      ...passing,
      ok: false,
      checkpoints: { ok: false, checked: 3, bad_seq: 300 },
    };
    expect(headline(verdictOf(status(bad)))).toBe(
      "The checkpoint at entry #300 does not match the log",
    );
  });
});

describe("alertCount", () => {
  it("is zero when passing or unchecked", () => {
    expect(alertCount(status(passing))).toBe(0);
    expect(alertCount(status(null))).toBe(0);
  });
  it("counts each failed test", () => {
    expect(alertCount(status(failingReports))).toBe(1);
  });
});

describe("firstFinding", () => {
  it("returns the first listed failure, or null", () => {
    expect(firstFinding(failingReports)).toEqual(finding);
    expect(firstFinding(passing)).toBeNull();
    expect(firstFinding(null)).toBeNull();
  });
});

describe("eventLabel", () => {
  it("maps known events to plain labels", () => {
    expect(eventLabel("tamper_check.failed")).toBe("Tamper check failed");
    expect(eventLabel("device.enrolled")).toBe("Device enrolled");
    expect(eventLabel("checkpoint.signed")).toBe("Checkpoint signed");
  });
  it("shows an unknown type as it is", () => {
    expect(eventLabel("review.confirmed")).toBe("Report confirmed");
    expect(eventLabel("something.new")).toBe("something.new");
  });
});

describe("displayValue", () => {
  it("shortens a hash to three groups", () => {
    expect(displayValue("9f3a71c2d04e" + "0".repeat(52))).toBe(
      "9F3A 71C2 D04E",
    );
  });
  it("keeps plain values and marks a missing one", () => {
    expect(displayValue("SIM-00317")).toBe("SIM-00317");
    expect(displayValue(null)).toBe("Nothing recorded");
  });
  it("writes a timestamp as a time", () => {
    expect(displayValue(at(9, 15).toISOString())).toBe("2 Dec 2026, 09:15");
  });
});

describe("time labels", () => {
  const now = at(11, 4);
  it("says how long ago", () => {
    expect(agoLabel(at(11, 4).toISOString(), now)).toBe("seconds ago");
    expect(agoLabel(at(11, 2).toISOString(), now)).toBe("2 minutes ago");
    expect(agoLabel(at(10, 3).toISOString(), now)).toBe("1 hour ago");
  });
  it("says today at, or the day", () => {
    expect(whenLabel(at(11, 2).toISOString(), now)).toBe("today at 11:02");
    expect(whenLabel(at(11, 2, 1).toISOString(), now)).toBe("1 Dec, 11:02");
  });
  it("shows an entry time as a clock time today", () => {
    expect(entryTime(at(10, 58).toISOString(), now)).toBe("10:58");
  });
  it("builds the sub-line", () => {
    expect(subline(status(passing), now)).toBe(
      "Last check today at 11:02 · runs every 15 minutes",
    );
    expect(subline(status(null), now)).toBe(
      "No check has run yet · runs every 15 minutes",
    );
  });
});

describe("pillState", () => {
  const now = at(11, 4);
  it("hides until the status loads", () => {
    expect(pillState(null, now).kind).toBe("hidden");
  });
  it("says not checked yet", () => {
    expect(pillState(status(null), now).kind).toBe("unchecked");
  });
  it("shows the alert", () => {
    expect(pillState(status(failingReports), now).kind).toBe("alert");
  });
  it("shows the intact line", () => {
    expect(pillState(status(passing), now)).toEqual({
      kind: "intact",
      text: "Log intact · checked 2 minutes ago · 415 entries",
    });
  });
});

describe("checkpoint download", () => {
  const signed = {
    checkpoint: { seq: 412, head_hash: "a".repeat(64), issued_at: "x" },
    server_key_id: "b".repeat(64),
    signature: "sig",
  } as unknown as Parameters<typeof checkpointFileName>[0];
  it("names the file after the entry", () => {
    expect(checkpointFileName(signed)).toBe("checkpoint-412.json");
  });
  it("keeps the signed body unchanged", () => {
    expect(JSON.parse(checkpointJson(signed))).toEqual(signed);
  });
});
