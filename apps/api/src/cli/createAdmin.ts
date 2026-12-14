import { createInterface } from "node:readline/promises";
import pg from "pg";
import { USERNAME_PATTERN, coordinatorRoleSchema } from "@plainsight/shared";
import { loadConfig } from "../config.js";
import { hashPassword, passwordProblem } from "../services/passwords.js";

// Creates a coordinator account, or resets its password. The first admin
// comes from here: no account and no password ship with the repo (S2.2).
//
//   npm run coordinator:create -- admin-01            (role admin, the default)
//   npm run coordinator:create -- reviewer-01 coordinator
//
// The password is read from the terminal, or from the COORDINATOR_PASSWORD
// variable for a scripted setup. It never goes on the command line.

async function readPassword(): Promise<string> {
  const fromEnv = process.env.COORDINATOR_PASSWORD;
  if (fromEnv) return fromEnv;
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    return await rl.question("Password (12 characters or more): ");
  } finally {
    rl.close();
  }
}

async function main(): Promise<void> {
  const [username = "", roleText = "admin"] = process.argv.slice(2);
  const role = coordinatorRoleSchema.safeParse(roleText);
  if (!USERNAME_PATTERN.test(username) || !role.success) {
    throw new Error(
      "Usage: npm run coordinator:create -- <username> [admin|coordinator]. " +
        "A username has 3 to 32 of a-z, 0-9, dot, dash and underscore.",
    );
  }
  const password = await readPassword();
  const problem = passwordProblem(password);
  if (problem) throw new Error(problem);

  const pool = new pg.Pool({ connectionString: loadConfig().ownerDatabaseUrl });
  try {
    const saved = await pool.query<{ fresh: boolean }>(
      `INSERT INTO coordinators (username, password_hash, role) VALUES ($1, $2, $3)
       ON CONFLICT (username) DO UPDATE
         SET password_hash = EXCLUDED.password_hash, role = EXCLUDED.role
       RETURNING (xmax = 0) AS fresh`,
      [username, await hashPassword(password), role.data],
    );
    // A new password ends each open session of the account.
    await pool.query(
      `DELETE FROM sessions WHERE coordinator_id =
         (SELECT coordinator_id FROM coordinators WHERE username = $1)`,
      [username],
    );
    const verb = saved.rows[0]?.fresh ? "Created" : "Updated";
    process.stdout.write(`${verb} ${role.data} "${username}".\n`);
  } finally {
    await pool.end();
  }
}

main().catch((error: unknown) => {
  process.stderr.write(
    `${error instanceof Error ? error.message : "Failed."}\n`,
  );
  process.exit(1);
});
