import {
  createHash,
  createPrivateKey,
  createPublicKey,
  generateKeyPairSync,
  sign,
  type KeyObject,
} from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import type { Pool, PoolClient } from "pg";
import {
  canonicalJson,
  toBase64Url,
  utf8Bytes,
  type ServerKey,
  type ServerKeys,
} from "@plainsight/shared";

// The server's signing key (S4.7): ECDSA P-256, in a PEM file outside the
// repo, named by SERVER_SIGNING_KEY_PATH. It signs receipts and checkpoints.
// `server_key_id` is the SHA-256 of the public key, so each signature names
// the key that made it.

export interface ServerSigningKey {
  /** Hex SHA-256 of the public key in SPKI DER form. */
  keyId: string;
  /** SPKI DER. */
  publicKey: Buffer;
  /** Signs the UTF-8 bytes of the canonical JSON of `value`: raw r||s, base64url. */
  sign(value: unknown): { canonical: string; signature: string };
}

function fromPrivateKey(privateKey: KeyObject): ServerSigningKey {
  if (
    privateKey.asymmetricKeyType !== "ec" ||
    privateKey.asymmetricKeyDetails?.namedCurve !== "prime256v1"
  )
    throw new Error("The server signing key must be an ECDSA P-256 key.");
  const publicKey = createPublicKey(privateKey).export({
    format: "der",
    type: "spki",
  });
  return {
    keyId: createHash("sha256").update(publicKey).digest("hex"),
    publicKey,
    sign(value) {
      const canonical = canonicalJson(value);
      const signature = toBase64Url(
        sign("sha256", utf8Bytes(canonical), {
          key: privateKey,
          dsaEncoding: "ieee-p1363",
        }),
      );
      return { canonical, signature };
    },
  };
}

/** A key that lives in memory only. For tests (S8.4). */
export function generateServerKey(): ServerSigningKey {
  return fromPrivateKey(
    generateKeyPairSync("ec", { namedCurve: "prime256v1" }).privateKey,
  );
}

/** Loads the key file. The error names the path and the fix, never the key. */
export function loadServerKey(path: string): ServerSigningKey {
  if (!existsSync(path))
    throw new Error(
      `No server signing key at ${path}. Create one with: npm run key:generate`,
    );
  let privateKey: KeyObject;
  try {
    privateKey = createPrivateKey(readFileSync(path, "utf8"));
  } catch {
    throw new Error(`The file at ${path} is not a private key in PEM form.`);
  }
  return fromPrivateKey(privateKey);
}

/**
 * Writes a new key file and refuses to replace one. Mode 0600 keeps it to the
 * API's user on Linux and macOS; on Windows the folder's own rights apply.
 */
export function createServerKeyFile(path: string): ServerSigningKey {
  if (existsSync(path))
    throw new Error(
      `A key already exists at ${path}. Move it away first: receipts signed with it stay verifiable only while its public key stays known.`,
    );
  const { privateKey } = generateKeyPairSync("ec", {
    namedCurve: "prime256v1",
  });
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, privateKey.export({ format: "pem", type: "pkcs8" }), {
    mode: 0o600,
    flag: "wx",
  });
  return fromPrivateKey(privateKey);
}

/** Records the public key, once. Old keys stay, so old receipts verify. */
export async function registerServerKey(
  db: Pick<Pool | PoolClient, "query">,
  key: ServerSigningKey,
): Promise<void> {
  await db.query(
    `INSERT INTO server_keys (server_key_id, public_key) VALUES ($1, $2)
     ON CONFLICT (server_key_id) DO NOTHING`,
    [key.keyId, key.publicKey],
  );
}

export async function listServerKeys(
  db: Pick<Pool | PoolClient, "query">,
): Promise<ServerKey[]> {
  const rows = await db.query<{
    server_key_id: string;
    public_key: Buffer;
    first_seen_at: Date;
  }>(
    "SELECT server_key_id, public_key, first_seen_at FROM server_keys ORDER BY first_seen_at, server_key_id",
  );
  return rows.rows.map((row) => ({
    server_key_id: row.server_key_id,
    public_key: toBase64Url(row.public_key),
    first_seen_at: row.first_seen_at.toISOString(),
  }));
}

export async function serverKeysAnswer(
  db: Pick<Pool | PoolClient, "query">,
  key: ServerSigningKey,
): Promise<ServerKeys> {
  return { current: key.keyId, keys: await listServerKeys(db) };
}
