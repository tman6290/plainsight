import canonicalize from "canonicalize";

// These two functions carry the trust layer: the phone and the server must
// hash the same bytes. A change here needs Tofa's go-ahead
// (docs/ARCHITECTURE.md, section 3.2).

/**
 * RFC 8785 (JSON Canonicalization Scheme) form of a JSON value.
 * Throws on a value JSON cannot carry: undefined, NaN, an infinity, a function.
 */
export function canonicalJson(value: unknown): string {
  assertJsonValue(value, "$");
  const out = canonicalize(value);
  if (out === undefined) {
    throw new TypeError("canonicalJson: the value has no JSON form");
  }
  return out;
}

function assertJsonValue(value: unknown, path: string): void {
  if (value === null) return;
  switch (typeof value) {
    case "string":
    case "boolean":
      return;
    case "number":
      if (!Number.isFinite(value)) {
        throw new TypeError(`canonicalJson: non-finite number at ${path}`);
      }
      return;
    case "object":
      if (Array.isArray(value)) {
        value.forEach((item, index) =>
          assertJsonValue(item, `${path}[${index}]`),
        );
        return;
      }
      for (const [key, item] of Object.entries(value)) {
        assertJsonValue(item, `${path}.${key}`);
      }
      return;
    default:
      throw new TypeError(
        `canonicalJson: ${typeof value} at ${path} has no JSON form`,
      );
  }
}

const encoder = new TextEncoder();

export function utf8Bytes(text: string): Uint8Array<ArrayBuffer> {
  return encoder.encode(text);
}

/** Lower-case hex SHA-256. Web Crypto, so the phone and the server share it. */
export async function sha256Hex(
  bytes: Uint8Array<ArrayBuffer> | ArrayBuffer,
): Promise<string> {
  const digest = await globalThis.crypto.subtle.digest("SHA-256", bytes);
  let hex = "";
  for (const byte of new Uint8Array(digest)) {
    hex += byte.toString(16).padStart(2, "0");
  }
  return hex;
}

/** SHA-256 over the UTF-8 bytes of the canonical form. */
export async function canonicalSha256Hex(value: unknown): Promise<string> {
  return sha256Hex(utf8Bytes(canonicalJson(value)));
}
