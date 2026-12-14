import type { Pool } from "pg";

// The API signs in as a role of its own, with the rights migration 005 gives
// the group role `plainsight_api` and no more (S10.2, S4.5). The password
// comes from API_DATABASE_URL in .env, so no migration file holds one.

export const API_GROUP_ROLE = "plainsight_api";
const ROLE_NAME = /^[a-z_][a-z0-9_]{0,62}$/;

/**
 * Creates the login role, or resets its password, and makes it a member of
 * the group role. Runs as the owner.
 */
export async function ensureApiLogin(
  pool: Pool,
  username: string,
  password: string,
): Promise<void> {
  if (!ROLE_NAME.test(username) || username === API_GROUP_ROLE)
    throw new Error(
      "The user in API_DATABASE_URL must be a plain lower-case role name, and not plainsight_api.",
    );
  if (password.length < 12)
    throw new Error(
      "The password in API_DATABASE_URL needs 12 characters or more.",
    );
  const owner = await pool.query<{ name: string }>(
    "SELECT current_user AS name",
  );
  if (owner.rows[0]?.name === username)
    throw new Error(
      "API_DATABASE_URL names the owner role. Give the API a role of its own.",
    );
  const exists = await pool.query("SELECT 1 FROM pg_roles WHERE rolname = $1", [
    username,
  ]);
  // CREATE ROLE takes no bind parameters. format() quotes the name as an
  // identifier and the password as a literal.
  const statement = await pool.query<{ sql: string }>(
    `SELECT format('%s ROLE %I LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE PASSWORD %L',
                   $1::text, $2::text, $3::text) AS sql`,
    [exists.rowCount === 0 ? "CREATE" : "ALTER", username, password],
  );
  const grant = await pool.query<{ sql: string }>(
    "SELECT format('GRANT %I TO %I', $1::text, $2::text) AS sql",
    [API_GROUP_ROLE, username],
  );
  const createSql = statement.rows[0]?.sql;
  const grantSql = grant.rows[0]?.sql;
  if (!createSql || !grantSql)
    throw new Error("could not build the role statements");
  await pool.query(createSql);
  await pool.query(grantSql);
}
