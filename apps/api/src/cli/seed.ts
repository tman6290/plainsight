import pg from "pg";
import { POLLING_UNITS_CSV, loadConfig } from "../config.js";
import { seedPollingUnits } from "../db/seed.js";

const config = loadConfig();
const pool = new pg.Pool({ connectionString: config.ownerDatabaseUrl });
try {
  const count = await seedPollingUnits(pool, POLLING_UNITS_CSV);
  console.log(`Seed: ${count} polling units in the database.`);
} finally {
  await pool.end();
}
