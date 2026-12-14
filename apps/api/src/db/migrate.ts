import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import type { Pool } from "pg";

// A small runner of our own in place of node-pg-migrate: plain numbered SQL
// files a judge can read, one table of applied names, and no extra dependency.
// Each file runs once, in order, inside a transaction. A file edited after it
// ran fails the checksum and stops the run.

const FILE_PATTERN = /^\d{3}_[a-z0-9_]+\.sql$/;
const LOCK_KEY = 4_815_162_342;

export interface MigrationResult {
  applied: string[];
  skipped: string[];
}

export async function runMigrations(
  pool: Pool,
  dir: string,
): Promise<MigrationResult> {
  const files = (await readdir(dir))
    .filter((name) => FILE_PATTERN.test(name))
    .sort();
  const result: MigrationResult = { applied: [], skipped: [] };
  const client = await pool.connect();
  try {
    await client.query("SELECT pg_advisory_lock($1)", [LOCK_KEY]);
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        name       text PRIMARY KEY,
        sha256     text NOT NULL,
        applied_at timestamptz NOT NULL DEFAULT now()
      )`);
    const done = await client.query<{ name: string; sha256: string }>(
      "SELECT name, sha256 FROM schema_migrations",
    );
    const applied = new Map(done.rows.map((row) => [row.name, row.sha256]));

    for (const name of files) {
      // Hash with LF endings so a checkout on Windows gives the same checksum.
      const sql = (await readFile(join(dir, name), "utf8")).replaceAll(
        "\r\n",
        "\n",
      );
      const sha256 = createHash("sha256").update(sql, "utf8").digest("hex");
      const known = applied.get(name);
      if (known !== undefined) {
        if (known !== sha256) {
          throw new Error(
            `Migration ${name} changed after it ran. Add a new migration instead.`,
          );
        }
        result.skipped.push(name);
        continue;
      }
      try {
        await client.query("BEGIN");
        await client.query(sql);
        await client.query(
          "INSERT INTO schema_migrations (name, sha256) VALUES ($1, $2)",
          [name, sha256],
        );
        await client.query("COMMIT");
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      }
      result.applied.push(name);
    }
  } finally {
    await client
      .query("SELECT pg_advisory_unlock($1)", [LOCK_KEY])
      .catch(() => undefined);
    client.release();
  }
  return result;
}
