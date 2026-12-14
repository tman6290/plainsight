import { describe, expect, it } from "vitest";
import { formatDateTime, formatDayTime, formatReceived } from "./format.js";
import { isTransientStatus } from "./errors.js";

const at = (y: number, m: number, d: number, h: number, min: number): string =>
  new Date(y, m, d, h, min).toISOString();

describe("formatDateTime", () => {
  it("writes day, month, year and a 24-hour time", () => {
    expect(formatDateTime(at(2026, 10, 30, 9, 15))).toBe("30 Nov 2026, 09:15");
  });
  it("returns unreadable input unchanged", () => {
    expect(formatDateTime("not a date")).toBe("not a date");
  });
});

describe("formatDayTime", () => {
  it("writes day, month and time without the year", () => {
    expect(formatDayTime(at(2026, 11, 1, 11, 30))).toBe("1 Dec, 11:30");
  });
  it("returns unreadable input unchanged", () => {
    expect(formatDayTime("nope")).toBe("nope");
  });
});

describe("formatReceived", () => {
  it("shows the time only on the captured day", () => {
    expect(
      formatReceived(at(2026, 10, 30, 9, 21), at(2026, 10, 30, 9, 15)),
    ).toBe("09:21");
  });
  it("adds the date when the day differs", () => {
    expect(
      formatReceived(at(2026, 11, 1, 0, 5), at(2026, 10, 30, 23, 50)),
    ).toBe("1 Dec 2026, 00:05");
  });
});

describe("isTransientStatus", () => {
  it("retries no response, 408, 429 and 5xx", () => {
    for (const s of [null, 408, 429, 500, 502, 503]) {
      expect(isTransientStatus(s)).toBe(true);
    }
  });
  it("does not retry other 4xx", () => {
    for (const s of [400, 401, 403, 404]) {
      expect(isTransientStatus(s)).toBe(false);
    }
  });
});
