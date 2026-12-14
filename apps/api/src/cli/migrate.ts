import pg from "pg";
import { MIGRATIONS_DIR, loadConfig, readEnv } from "../config.js";
import { ensureApiLogin } from "../db/apiRole.js";
import { runMigrations } from "../db/migrate.js";

const config = loadConfig();
const pool = new pg.Pool({ connectionString: config.ownerDatabaseUrl });
try {
  const result = await runMigrations(pool, MIGRATIONS_DIR);
  for (const name of result.applied) console.log(`applied  ${name}`);
  for (const name of result.skipped) console.log(`up to date  ${name}`);
  console.log(
    `Migrations: ${result.applied.length} applied, ${result.skipped.length} already in place.`,
  );

  // The API's own login (S10.2). Its name and password come from .env.
  const apiUrl = readEnv().API_DATABASE_URL;
  if (config.apiRoleSeparate && apiUrl) {
    const url = new URL(apiUrl);
    const username = decodeURIComponent(url.username);
    await ensureApiLogin(pool, username, decodeURIComponent(url.password));
    console.log(`API role ${username}: ready.`);
  } else {
    console.log(
      "API_DATABASE_URL is not set: the API will run as the owner role. See .env.example.",
    );
  }
} finally {
  await pool.end();
}
