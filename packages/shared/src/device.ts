import { z } from "zod";
import { sha256Hex, utf8Bytes } from "./canonical.js";

// Device keys, signatures and invite codes (docs/ARCHITECTURE.md, section 3.2).
// The phone and the server share this file, so both sign and check the same
// bytes. A change to the signing rules needs Tofa's go-ahead.

const B64URL =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

/** base64url without padding. No Buffer, so it runs in a browser. */
export function toBase64Url(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i] ?? 0;
    const b = bytes[i + 1] ?? 0;
    const c = bytes[i + 2] ?? 0;
    out += B64URL.charAt(a >> 2);
    out += B64URL.charAt(((a & 3) << 4) | (b >> 4));
    if (i + 1 < bytes.length) out += B64URL.charAt(((b & 15) << 2) | (c >> 6));
    if (i + 2 < bytes.length) out += B64URL.charAt(c & 63);
  }
  return out;
}

/** Returns null for text that is not base64url. */
export function fromBase64Url(text: string): Uint8Array<ArrayBuffer> | null {
  if (!/^[A-Za-z0-9_-]*$/.test(text) || text.length % 4 === 1) return null;
  const out = new Uint8Array(Math.floor((text.length * 3) / 4));
  let bits = 0;
  let value = 0;
  let at = 0;
  for (const char of text) {
    value = (value << 6) | B64URL.indexOf(char);
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out[at] = (value >> bits) & 255;
      at += 1;
    }
  }
  return out;
}

/** ECDSA P-256 signature in the raw r||s form (IEEE P1363): 64 bytes, base64url. */
export const SIGNATURE_PATTERN = /^[A-Za-z0-9_-]{86}$/;
export const signatureSchema = z.string().regex(SIGNATURE_PATTERN);

export const DEVICE_KEY_ALGORITHM = { name: "ECDSA", namedCurve: "P-256" };
const SIGN_ALGORITHM = { name: "ECDSA", hash: "SHA-256" };

/** Signs the UTF-8 bytes of a canonical payload with the device key. Web Crypto. */
export async function signCanonical(
  privateKey: Parameters<typeof globalThis.crypto.subtle.sign>[1],
  canonical: string,
): Promise<string> {
  const signature = await globalThis.crypto.subtle.sign(
    SIGN_ALGORITHM,
    privateKey,
    utf8Bytes(canonical),
  );
  return toBase64Url(new Uint8Array(signature));
}

/** The device id: lower-case hex SHA-256 of the public key in SPKI DER form. */
export function deviceIdOf(spki: Uint8Array<ArrayBuffer>): Promise<string> {
  return sha256Hex(spki);
}

/** A P-256 public key in SPKI DER form is 91 bytes: 122 base64url characters. */
export const PUBLIC_KEY_PATTERN = /^[A-Za-z0-9_-]{122}$/;

// Invite codes: 160 random bits as 32 characters of Crockford base32, which
// leaves out I, L, O and U so a code survives being read aloud (S1.1).
export const INVITE_ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
export const INVITE_CODE_PATTERN = /^[0-9A-HJKMNP-TV-Z]{32}$/;
export const INVITE_CODE_BYTES = 20;

export function encodeInviteCode(bytes: Uint8Array): string {
  let out = "";
  let bits = 0;
  let value = 0;
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      out += INVITE_ALPHABET.charAt((value >> bits) & 31);
    }
    value &= (1 << bits) - 1;
  }
  return out;
}

export const enrolRequestSchema = z.strictObject({
  invite_code: z.string().regex(INVITE_CODE_PATTERN),
  /** SPKI DER, base64url. */
  public_key: z.string().regex(PUBLIC_KEY_PATTERN),
});
export type EnrolRequest = z.infer<typeof enrolRequestSchema>;

export const enrolResponseSchema = z.object({
  device: z.object({ device_id: z.string(), enrolled_at: z.string() }),
});
export type EnrolResponse = z.infer<typeof enrolResponseSchema>;
