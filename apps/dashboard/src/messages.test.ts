import { describe, expect, it } from "vitest";
import { messages } from "./messages";

describe("messages.expiryValue", () => {
  it("states the server's invite lifetime in hours or whole days", () => {
    expect(messages.expiryValue(1)).toBe("After 1 hour");
    expect(messages.expiryValue(24)).toBe("After 24 hours");
    expect(messages.expiryValue(36)).toBe("After 36 hours");
    expect(messages.expiryValue(168)).toBe("After 7 days");
  });
});
