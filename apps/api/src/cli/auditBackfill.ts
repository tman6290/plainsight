import pg from "pg";
import { loadConfig } from "../config.js";
import { backfillAudit } from "../services/audit.js";
import { issueMissingReceipts } from "../services/receipts.js";
import { loadServerKey, registerServerKey } from "../services/serverKey.js";

// Run once, right after migration 005: writes audit entries for the devices,
// reports and AI outputs that existed before the log did, marked as
// backfilled. Running it again writes nothing new.
const config = loadConfig();
const pool = new pg.Pool({ connectionString: config.ownerDatabaseUrl });
try {
  const result = await backfillAudit(pool);
  console.log(
    `Backfilled entries: ${result.devices} devices, ${result.revocations} revocations, ` +
      `${result.reports} reports, ${result.ai_outputs} AI outputs.`,
  );
  // A backfilled report gets a receipt too, signed now by the server key.
  const key = loadServerKey(config.serverSigningKeyPath);
  await registerServerKey(pool, key);
  console.log(`Receipts issued: ${await issueMissingReceipts(pool, key)}.`);
} finally {
  await pool.end();
}
