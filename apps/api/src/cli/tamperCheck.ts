import pg from "pg";
import { loadConfig } from "../config.js";
import { runTamperCheck } from "../services/tamper.js";

// Runs the tamper check once and prints the result. Exit code 1 when a test
// fails. The output names records by id and never prints report text.

const pool = new pg.Pool({ connectionString: loadConfig().databaseUrl });
try {
  const report = await runTamperCheck(pool);
  const { chain, checkpoints, reports } = report;
  console.log(
    chain.ok
      ? `Test 1, audit chain: passed. ${chain.entries} entries recomputed from the first one.`
      : `Test 1, audit chain: FAILED at entry ${chain.broken_seq} (${chain.reason}). ${chain.entries} entries read.`,
  );
  console.log(
    checkpoints.ok
      ? `Checkpoints: passed. Checked: ${checkpoints.checked}. Each matches the log and carries a valid signature.`
      : `Checkpoints: FAILED. The checkpoint at entry ${checkpoints.bad_seq} does not match the log or its signature.`,
  );
  console.log(
    reports.ok
      ? `Test 2, stored reports: passed. Checked: ${reports.checked}. Each matches what its observer signed.`
      : `Test 2, stored reports: FAILED. ${reports.failed} of ${reports.checked} reports differ.`,
  );
  for (const failure of reports.failures) {
    const where =
      failure.audit_seq === null ? "" : `, log entry ${failure.audit_seq}`;
    const what =
      failure.field === null
        ? ""
        : `, ${failure.field}: signed ${failure.signed ?? "(none)"}, stored ${failure.stored ?? "(none)"}`;
    console.log(
      `  ${failure.kind} ${failure.report_id ?? ""}: ${failure.test}${where}${what}`,
    );
  }
  console.log(
    report.ok
      ? `Log intact. Checked in ${report.duration_ms} ms.`
      : "The check found differences. It detects them; a person decides what they mean.",
  );
  if (!report.ok) process.exitCode = 1;
} finally {
  await pool.end();
}
