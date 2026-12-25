import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loadConfig } from "../src/config.js";

const OWNER = "postgres://owner:not-a-secret@localhost:5432/plainsight";
const RESTRICTED = "postgres://app:not-a-secret@localhost:5432/plainsight";

describe("database logins (S10.2)", () => {
  // A developer's own .env would fill in what a test leaves out.
  beforeEach(() => {
    vi.spyOn(process, "loadEnvFile").mockImplementation(() => undefined);
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it("starts the API with the restricted login alone", () => {
    vi.stubEnv("DATABASE_URL", undefined);
    vi.stubEnv("API_DATABASE_URL", RESTRICTED);
    const config = loadConfig();
    expect(config.databaseUrl).toBe(RESTRICTED);
    expect(config.apiRoleSeparate).toBe(true);
    // A command that needs the owner says so, and never falls back.
    expect(() => config.ownerDatabaseUrl).toThrow("DATABASE_URL");
  });

  it("keeps the two logins apart when both are set", () => {
    vi.stubEnv("DATABASE_URL", OWNER);
    vi.stubEnv("API_DATABASE_URL", RESTRICTED);
    const config = loadConfig();
    expect(config.databaseUrl).toBe(RESTRICTED);
    expect(config.ownerDatabaseUrl).toBe(OWNER);
  });

  it("reports the owner's login as the API's when no other is set", () => {
    vi.stubEnv("DATABASE_URL", OWNER);
    vi.stubEnv("API_DATABASE_URL", undefined);
    expect(loadConfig().apiRoleSeparate).toBe(false);
  });

  it("refuses to start with neither", () => {
    vi.stubEnv("DATABASE_URL", undefined);
    vi.stubEnv("API_DATABASE_URL", undefined);
    expect(() => loadConfig()).toThrow("DATABASE_URL");
  });
});
