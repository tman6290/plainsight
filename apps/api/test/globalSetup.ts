import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import pg from "pg";
import type { TestProject } from "vitest/node";
import {
  MIGRATIONS_DIR,
  POLLING_UNITS_CSV,
  testDatabaseUrl,
} from "../src/config.js";
import { ensureApiLogin } from "../src/db/apiRole.js";
import { runMigrations } from "../src/db/migrate.js";
import { seedPollingUnits } from "../src/db/seed.js";

// Runs once before the API tests:
// 1. creates the test database if it is missing, migrates and seeds it;
// 2. generates short synthetic audio clips with ffmpeg (tones and silence, no
//    voice), since recordings stay out of git.

declare module "vitest" {
  export interface ProvidedContext {
    testDatabaseUrl: string;
    /** The same database, as the API's restricted role. */
    testApiDatabaseUrl: string;
    fixturesDir: string;
  }
}

function ffmpeg(args: string[]): void {
  try {
    execFileSync(
      "ffmpeg",
      ["-hide_banner", "-loglevel", "error", "-y", ...args],
      { stdio: "pipe" },
    );
  } catch (error) {
    throw new Error(
      "The API tests need ffmpeg and ffprobe on the PATH to build and check audio fixtures " +
        "(winget install Gyan.FFmpeg).",
      { cause: error },
    );
  }
}

export default async function setup(project: TestProject): Promise<() => void> {
  const url = new URL(testDatabaseUrl());
  const name = url.pathname.slice(1);
  if (!/^[a-z0-9_]+_test$/.test(name)) {
    throw new Error(
      "The test database name must end in _test. Tests empty its tables.",
    );
  }

  const adminUrl = new URL(url);
  adminUrl.pathname = "/postgres";
  const admin = new pg.Client({ connectionString: adminUrl.toString() });
  await admin.connect();
  try {
    const exists = await admin.query(
      "SELECT 1 FROM pg_database WHERE datname = $1",
      [name],
    );
    // The name passed the pattern above, so it is safe as an identifier.
    if (exists.rowCount === 0) await admin.query(`CREATE DATABASE ${name}`);
  } finally {
    await admin.end();
  }

  // The app under test signs in as a restricted role, as it should on a
  // host. The role gets a new random password on each run (S8.4).
  const apiUrl = new URL(url);
  apiUrl.username = "plainsight_api_test";
  apiUrl.password = randomBytes(24).toString("hex");

  const pool = new pg.Pool({ connectionString: url.toString() });
  try {
    await runMigrations(pool, MIGRATIONS_DIR);
    await ensureApiLogin(pool, apiUrl.username, apiUrl.password);
    await seedPollingUnits(pool, POLLING_UNITS_CSV);
  } finally {
    await pool.end();
  }

  const fixturesDir = mkdtempSync(join(tmpdir(), "plainsight-fixtures-"));
  const tone = [
    "-f",
    "lavfi",
    "-i",
    "sine=frequency=440:duration=2",
    "-ac",
    "1",
  ];
  ffmpeg([
    ...tone,
    "-c:a",
    "libopus",
    "-b:a",
    "24k",
    join(fixturesDir, "tone.webm"),
  ]);
  ffmpeg([
    ...tone,
    "-c:a",
    "aac",
    "-b:a",
    "24k",
    join(fixturesDir, "tone.mp4"),
  ]);
  ffmpeg([
    "-f",
    "lavfi",
    "-i",
    "anullsrc=r=16000:cl=mono",
    "-t",
    "125",
    "-c:a",
    "libopus",
    "-b:a",
    "8k",
    join(fixturesDir, "too-long.webm"),
  ]);

  project.provide("testDatabaseUrl", url.toString());
  project.provide("testApiDatabaseUrl", apiUrl.toString());
  project.provide("fixturesDir", fixturesDir);

  return () => rmSync(fixturesDir, { recursive: true, force: true });
}
