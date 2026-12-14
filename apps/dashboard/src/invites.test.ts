import { describe, expect, it } from "vitest";
import {
  buildQr,
  inviteLink,
  modulesToPath,
  observerOrigin,
  shortDeviceId,
  shortInviteCode,
} from "./invites.js";

const here = (port: string) => ({
  origin: `http://localhost${port === "" ? "" : `:${port}`}`,
  protocol: "http:",
  hostname: "localhost",
  port,
});

describe("shortDeviceId", () => {
  it("keeps four characters at each end, in upper case", () => {
    expect(shortDeviceId("9f3a" + "0".repeat(56) + "d04e")).toBe("9F3A…D04E");
  });
});

describe("shortInviteCode", () => {
  it("shows only the last four characters", () => {
    expect(shortInviteCode("abcdefghijklmnopqrstuvwxyzK7Q2")).toBe("…K7Q2");
  });
});

describe("observerOrigin", () => {
  it("uses the configured origin and drops a trailing slash", () => {
    expect(observerOrigin("https://observe.example/", here("5174"))).toBe(
      "https://observe.example",
    );
  });
  it("maps the dev dashboard port to the dev observer port", () => {
    expect(observerOrigin(undefined, here("5174"))).toBe(
      "http://localhost:5173",
    );
  });
  it("falls back to the page origin elsewhere", () => {
    expect(observerOrigin("  ", here(""))).toBe("http://localhost");
  });
});

describe("inviteLink", () => {
  it("puts the code in the fragment", () => {
    expect(inviteLink("https://o.example", "CODE")).toBe(
      "https://o.example/join#CODE",
    );
  });
});

describe("modulesToPath", () => {
  it("joins runs of dark modules and offsets by the quiet zone", () => {
    const rows = [
      [true, true, false],
      [false, true, true],
    ];
    expect(modulesToPath(rows, 1)).toBe("M1 1h2v1h-2zM2 2h2v1h-2z");
  });
  it("is empty when no module is dark", () => {
    expect(modulesToPath([[false, false]], 4)).toBe("");
  });
});

describe("buildQr", () => {
  it("builds a square with a quiet zone and some dark modules", () => {
    const qr = buildQr("https://o.example/join#" + "A".repeat(32));
    expect(qr.size).toBeGreaterThan(8);
    expect((qr.size - 8) % 4).toBe(1);
    expect(qr.path.startsWith("M")).toBe(true);
  });
});
