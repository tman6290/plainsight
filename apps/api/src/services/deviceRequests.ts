import { verify } from "node:crypto";
import type { Request } from "express";
import type { Pool } from "pg";
import {
  canonicalJson,
  fromBase64Url,
  REQUEST_MAX_SKEW_MS,
  SIGNED_REQUEST_HEADERS,
  signatureSchema,
  signedRequestBody,
  signedRequestV1Schema,
  utf8Bytes,
} from "@plainsight/shared";
import { HttpError } from "../http/errors.js";
import { parsePublicKey } from "./devices.js";
import type { WindowLimiter } from "./limits.js";

// Signed requests from a phone (docs/ARCHITECTURE.md section 3.2, S3.9). A
// phone that reads the status of its reports proves which device it is with
// the device key: a signature over the method, the path, a timestamp and a
// nonce. A captured request cannot be replayed: the nonce works once and the
// timestamp goes stale after five minutes.

/** Nonces stay remembered for longer than a timestamp stays valid. */
const NONCE_TTL_MS = 2 * REQUEST_MAX_SKEW_MS;
const MAX_NONCES = 100_000;

export interface NonceStore {
  /** False when the nonce was seen before. */
  spend(deviceId: string, nonce: string): boolean;
}

/**
 * In memory, in one API process, as the rate limits are. A restart forgets
 * the nonces; the timestamp still bounds a replay to five minutes.
 */
export function createNonceStore(now: () => number = Date.now): NonceStore {
  const seen = new Map<string, number>();
  return {
    spend(deviceId, nonce) {
      const at = now();
      if (seen.size >= MAX_NONCES) {
        for (const [key, expires] of seen) if (expires <= at) seen.delete(key);
        // Still full: refuse rather than forget a live nonce.
        if (seen.size >= MAX_NONCES) return false;
      }
      const key = `${deviceId}:${nonce}`;
      const expires = seen.get(key);
      if (expires !== undefined && expires > at) return false;
      seen.set(key, at + NONCE_TTL_MS);
      return true;
    },
  };
}

export interface DeviceRequestDeps {
  pool: Pool;
  nonces: NonceStore;
  /** Reads per device in a minute, counted after the signature check. */
  reads: WindowLimiter;
  now?: () => number;
}

const refused = (): HttpError =>
  new HttpError(
    401,
    "bad_signature",
    "This request is not signed by a phone set up with this observer group.",
  );

/**
 * Checks a signed GET and returns the device id. `path` is the route's own
 * constant, never text from the request, so a signature for one route opens
 * no other.
 */
export async function verifyDeviceRequest(
  deps: DeviceRequestDeps,
  req: Request,
  path: string,
): Promise<string> {
  const now = deps.now ?? Date.now;
  const signature = signatureSchema.safeParse(
    req.get(SIGNED_REQUEST_HEADERS.signature),
  );
  const body = signedRequestV1Schema.safeParse(
    signedRequestBody(
      path,
      req.get(SIGNED_REQUEST_HEADERS.device) ?? "",
      req.get(SIGNED_REQUEST_HEADERS.timestamp) ?? "",
      req.get(SIGNED_REQUEST_HEADERS.nonce) ?? "",
    ),
  );
  if (!signature.success || !body.success) throw refused();

  const found = await deps.pool.query<{
    public_key: Buffer;
    revoked_at: Date | null;
  }>("SELECT public_key, revoked_at FROM devices WHERE device_id = $1", [
    body.data.device_id,
  ]);
  const device = found.rows[0];
  if (!device) throw refused();
  const key = parsePublicKey(device.public_key);
  const raw = fromBase64Url(signature.data);
  const valid =
    key !== null &&
    raw !== null &&
    raw.length === 64 &&
    verify(
      "sha256",
      utf8Bytes(canonicalJson(body.data)),
      { key, dsaEncoding: "ieee-p1363" },
      raw,
    );
  if (!valid) throw refused();
  // After the signature, so only the device itself learns that it is revoked.
  if (device.revoked_at) {
    throw new HttpError(
      403,
      "device_revoked",
      "This phone's access was withdrawn. Ask your coordinator.",
    );
  }
  if (Math.abs(Date.parse(body.data.timestamp) - now()) > REQUEST_MAX_SKEW_MS) {
    throw new HttpError(
      401,
      "stale_request",
      "The request's time is too far from the server's. Check the phone's clock.",
    );
  }
  if (!deps.nonces.spend(body.data.device_id, body.data.nonce)) {
    throw new HttpError(
      401,
      "replayed_request",
      "This request was already used.",
    );
  }
  if (!deps.reads.take(body.data.device_id)) {
    throw new HttpError(
      429,
      "rate_limited",
      "Too many requests from this phone at once. Try again in a minute.",
    );
  }
  return body.data.device_id;
}
