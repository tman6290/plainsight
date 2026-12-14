import { argon2, randomBytes, timingSafeEqual } from "node:crypto";
import { MAX_PASSWORD_CHARS, MIN_PASSWORD_CHARS } from "@plainsight/shared";

// Coordinator passwords (S2.1): argon2id through node:crypto, so no native
// add-on and no extra dependency. The parameters are the OWASP minimum for
// argon2id: 19 MiB of memory, 2 passes, 1 lane. Each hash stores its own
// parameters, so raising them later leaves old hashes readable.

const MEMORY_KIB = 19_456;
const PASSES = 2;
const PARALLELISM = 1;
const TAG_BYTES = 32;
const SALT_BYTES = 16;

const PHC_PATTERN =
  /^\$argon2id\$v=19\$m=(\d{1,8}),t=(\d{1,3}),p=(\d{1,2})\$([A-Za-z0-9+/]{8,64})\$([A-Za-z0-9+/]{22,128})$/;

function derive(
  password: string,
  salt: Buffer,
  memory: number,
  passes: number,
  parallelism: number,
  tagLength: number,
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    argon2(
      "argon2id",
      {
        message: Buffer.from(password.normalize("NFKC"), "utf8"),
        nonce: salt,
        memory,
        passes,
        parallelism,
        tagLength,
      },
      (error, key) => {
        if (error) reject(error);
        else resolve(Buffer.from(key));
      },
    );
  });
}

const unpadded = (bytes: Buffer): string =>
  bytes.toString("base64").replaceAll("=", "");

/** Why a new password is refused, or null. Length only, no composition rules (S2.1). */
export function passwordProblem(password: string): string | null {
  if (password.length < MIN_PASSWORD_CHARS)
    return `The password needs ${MIN_PASSWORD_CHARS} characters or more.`;
  if (password.length > MAX_PASSWORD_CHARS)
    return `The password may hold ${MAX_PASSWORD_CHARS} characters at most.`;
  return null;
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(SALT_BYTES);
  const tag = await derive(
    password,
    salt,
    MEMORY_KIB,
    PASSES,
    PARALLELISM,
    TAG_BYTES,
  );
  return `$argon2id$v=19$m=${MEMORY_KIB},t=${PASSES},p=${PARALLELISM}$${unpadded(salt)}$${unpadded(tag)}`;
}

export async function verifyPassword(
  password: string,
  stored: string,
): Promise<boolean> {
  const match = PHC_PATTERN.exec(stored);
  if (!match) return false;
  const [, memory, passes, parallelism, saltText, tagText] = match;
  const salt = Buffer.from(saltText ?? "", "base64");
  const expected = Buffer.from(tagText ?? "", "base64");
  const actual = await derive(
    password,
    salt,
    Number(memory),
    Number(passes),
    Number(parallelism),
    expected.length,
  );
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

let dummy: Promise<string> | null = null;

/**
 * Spends the same work as a real check when the username is unknown, so the
 * response time does not reveal which usernames exist (S2.3).
 */
export async function burnPasswordCheck(password: string): Promise<void> {
  dummy ??= hashPassword("no account uses this password");
  await verifyPassword(password, await dummy);
}
