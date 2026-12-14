import { z } from "zod";
import { canonicalJson, sha256Hex, utf8Bytes } from "./canonical.js";
import {
  DEVICE_KEY_ALGORITHM,
  fromBase64Url,
  signatureSchema,
  toBase64Url,
} from "./device.js";
import { SHA256_HEX_PATTERN } from "./report.js";
import { UUID_V7_PATTERN } from "./uuid.js";

// Audit log, receipt and checkpoint formats (docs/ARCHITECTURE.md, section
// 3.2). The phone, the server and the command-line tools share this file, so
// each of them hashes and checks the same bytes. A change to a format or a
// hashing rule here needs Tofa's go-ahead and a decisions-log entry.

const hex64 = z.string().regex(SHA256_HEX_PATTERN);
/** ISO 8601, UTC, with the trailing Z. */
const utcTime = z.iso.datetime();

/** `prev_hash` of the first entry: 32 zero bytes. */
export const ZERO_HASH = "0".repeat(64);

export const AUDIT_EVENT_TYPES = [
  "device.enrolled",
  "device.revoked",
  "report.received",
  "ai.output_attached",
  "checkpoint.signed",
  "tamper_check.failed",
  // Prompt 06: a coordinator's decisions, audio deletion and exports.
  "review.confirmed",
  "review.corrected",
  "review.merged",
  "review.rejected",
  "audio.deleted",
  "export.created",
] as const;
export type AuditEventType = (typeof AUDIT_EVENT_TYPES)[number];

/**
 * Audit payloads hold ids, hashes, times and flags (S4.9). The value types
 * are narrow on purpose: strings, whole numbers, booleans and null survive a
 * trip through the database byte for byte, and a fraction might not.
 */
export const auditPayloadSchema = z.record(
  z.string(),
  z.union([z.string(), z.number().int(), z.boolean(), z.null()]),
);
export type AuditPayload = z.infer<typeof auditPayloadSchema>;

/** The part of an entry that the hash covers, beside `prev_hash`. */
export interface AuditEntryBody {
  seq: number;
  event_type: string;
  subject_id: string;
  payload: AuditPayload;
  /** ISO 8601 UTC with milliseconds: `2026-12-03T09:21:07.123Z`. */
  created_at: string;
}

export const auditEntrySchema = z.strictObject({
  seq: z.number().int().min(1),
  prev_hash: hex64,
  entry_hash: hex64,
  event_type: z.string().min(1).max(64),
  subject_id: z.string().max(128),
  payload: auditPayloadSchema,
  created_at: utcTime,
});
export type AuditEntry = z.infer<typeof auditEntrySchema>;

function hexToBytes(hex: string): Uint8Array {
  if (!SHA256_HEX_PATTERN.test(hex))
    throw new TypeError("expected 64 lower-case hex characters");
  const out = new Uint8Array(32);
  for (let i = 0; i < 32; i += 1)
    out[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}

/**
 * entry_hash = SHA-256( prev_hash || UTF-8( canonical_json({seq, event_type,
 * subject_id, payload, created_at}) ) ). `prev_hash` enters as 32 raw bytes.
 */
export async function auditEntryHash(
  prevHash: string,
  body: AuditEntryBody,
): Promise<string> {
  const prev = hexToBytes(prevHash);
  const rest = utf8Bytes(
    canonicalJson({
      seq: body.seq,
      event_type: body.event_type,
      subject_id: body.subject_id,
      payload: body.payload,
      created_at: body.created_at,
    }),
  );
  const bytes = new Uint8Array(prev.length + rest.length);
  bytes.set(prev, 0);
  bytes.set(rest, prev.length);
  return sha256Hex(bytes);
}

export type ChainResult =
  | { ok: true; count: number; head_hash: string }
  | {
      ok: false;
      /** The first entry that fails. */
      broken_seq: number;
      reason: "seq_gap" | "prev_hash_mismatch" | "entry_hash_mismatch";
    };

/**
 * Recomputes a run of entries in order. `startSeq` and `startPrevHash` say
 * where the run must begin: 1 and the zero hash for the whole log.
 */
export async function verifyChain(
  entries: readonly AuditEntry[],
  startSeq = 1,
  startPrevHash = ZERO_HASH,
): Promise<ChainResult> {
  let expectedSeq = startSeq;
  let prev = startPrevHash;
  for (const entry of entries) {
    if (entry.seq !== expectedSeq) {
      // A missing entry breaks the log at the place it should hold.
      return { ok: false, broken_seq: expectedSeq, reason: "seq_gap" };
    }
    if (entry.prev_hash !== prev) {
      return {
        ok: false,
        broken_seq: entry.seq,
        reason: "prev_hash_mismatch",
      };
    }
    if ((await auditEntryHash(prev, entry)) !== entry.entry_hash) {
      return {
        ok: false,
        broken_seq: entry.seq,
        reason: "entry_hash_mismatch",
      };
    }
    prev = entry.entry_hash;
    expectedSeq += 1;
  }
  return { ok: true, count: entries.length, head_hash: prev };
}

// --- Server key ---

/** Lower-case hex SHA-256 of the server public key in SPKI DER form. */
export function serverKeyIdOf(spki: Uint8Array<ArrayBuffer>): Promise<string> {
  return sha256Hex(spki);
}

export const serverKeySchema = z.object({
  server_key_id: hex64,
  /** ECDSA P-256, SPKI DER, base64url. */
  public_key: z.string().regex(/^[A-Za-z0-9_-]{122}$/),
  first_seen_at: utcTime,
});
export type ServerKey = z.infer<typeof serverKeySchema>;

export const serverKeysSchema = z.object({
  /** The key that signs today. */
  current: hex64,
  /** Each key the server has signed with, so an old receipt still verifies. */
  keys: z.array(serverKeySchema),
});
export type ServerKeys = z.infer<typeof serverKeysSchema>;

/**
 * Verifies a signature over the UTF-8 bytes of a canonical JSON string:
 * ECDSA P-256 with SHA-256, raw r||s, base64url. Web Crypto, so the phone and
 * the server run the same check. False for any malformed input.
 */
export async function verifyCanonicalSignature(
  publicKeySpkiBase64Url: string,
  canonical: string,
  signature: string,
): Promise<boolean> {
  const spki = fromBase64Url(publicKeySpkiBase64Url);
  const raw = fromBase64Url(signature);
  if (!spki || !raw || raw.length !== 64) return false;
  try {
    const key = await globalThis.crypto.subtle.importKey(
      "spki",
      spki,
      DEVICE_KEY_ALGORITHM,
      false,
      ["verify"],
    );
    return await globalThis.crypto.subtle.verify(
      { name: "ECDSA", hash: "SHA-256" },
      key,
      raw,
      utf8Bytes(canonical),
    );
  } catch {
    return false;
  }
}

// --- Receipt, v1 ---

export const receiptV1Schema = z.strictObject({
  v: z.literal(1),
  report_id: z.string().regex(UUID_V7_PATTERN),
  payload_sha256: hex64,
  received_at: utcTime,
  audit_seq: z.number().int().min(1),
  audit_entry_hash: hex64,
  server_key_id: hex64,
});
export type ReceiptV1 = z.infer<typeof receiptV1Schema>;

/** A receipt with the server's signature over its canonical form beside it. */
export const signedReceiptSchema = z.strictObject({
  receipt: receiptV1Schema,
  signature: signatureSchema,
});
export type SignedReceipt = z.infer<typeof signedReceiptSchema>;

// --- Checkpoint ---

/** The signed body: exactly these three fields. */
export const checkpointSchema = z.strictObject({
  seq: z.number().int().min(1),
  head_hash: hex64,
  issued_at: utcTime,
});
export type Checkpoint = z.infer<typeof checkpointSchema>;

export const signedCheckpointSchema = z.strictObject({
  checkpoint: checkpointSchema,
  server_key_id: hex64,
  signature: signatureSchema,
});
export type SignedCheckpoint = z.infer<typeof signedCheckpointSchema>;

export const checkpointListSchema = z.object({
  checkpoints: z.array(signedCheckpointSchema),
});
export type CheckpointList = z.infer<typeof checkpointListSchema>;

export const latestCheckpointSchema = z.object({
  /** Null until the server has signed its first checkpoint. */
  checkpoint: signedCheckpointSchema.nullable(),
});

/** Looks the key up by id and checks the signature over the canonical form. */
export async function verifySigned(
  value: unknown,
  serverKeyId: string,
  signature: string,
  keys: readonly ServerKey[],
): Promise<boolean> {
  const key = keys.find((item) => item.server_key_id === serverKeyId);
  if (!key) return false;
  // The id must be the hash of the key it names.
  const spki = fromBase64Url(key.public_key);
  if (!spki || (await serverKeyIdOf(spki)) !== serverKeyId) return false;
  return verifyCanonicalSignature(
    key.public_key,
    canonicalJson(value),
    signature,
  );
}

export type CheckpointConflict =
  | { kind: "none" }
  /** The same position in the log, signed with two different heads. */
  | { kind: "fork"; seq: number }
  /** The server's latest checkpoint sits behind one this phone already holds. */
  | { kind: "rollback"; seq: number; seen_seq: number };

/**
 * Compares a checkpoint the server just served as its latest with the ones a
 * phone has kept (S4.8).
 */
export function checkpointConflict(
  stored: readonly Checkpoint[],
  incoming: Checkpoint,
): CheckpointConflict {
  let highest = 0;
  for (const seen of stored) {
    if (seen.seq === incoming.seq && seen.head_hash !== incoming.head_hash)
      return { kind: "fork", seq: incoming.seq };
    highest = Math.max(highest, seen.seq);
  }
  if (incoming.seq < highest)
    return { kind: "rollback", seq: incoming.seq, seen_seq: highest };
  return { kind: "none" };
}

// --- Public log entries, for receipt verification ---

export const MAX_AUDIT_PAGE = 1000;

export const auditEntriesQuerySchema = z.strictObject({
  from: z.coerce.number().int().min(1),
  to: z.coerce.number().int().min(1),
});

export const auditEntriesSchema = z.object({
  entries: z.array(auditEntrySchema),
});
export type AuditEntries = z.infer<typeof auditEntriesSchema>;

export type ReceiptCheck =
  | {
      ok: true;
      /** The checkpoint the entry sits under. */
      checkpoint: Checkpoint;
    }
  | {
      ok: false;
      reason:
        | "bad_receipt"
        | "bad_signature"
        | "unknown_key"
        | "no_checkpoint"
        | "bad_checkpoint"
        | "not_yet_covered"
        | "entry_missing"
        | "entry_mismatch"
        | "chain_broken";
    };

/** Step 1 of a receipt check, and the only step that works with no network. */
export async function verifyReceiptSignature(
  signed: SignedReceipt,
  keys: readonly ServerKey[],
): Promise<"ok" | "unknown_key" | "bad_signature"> {
  if (!keys.some((key) => key.server_key_id === signed.receipt.server_key_id))
    return "unknown_key";
  return (await verifySigned(
    signed.receipt,
    signed.receipt.server_key_id,
    signed.signature,
    keys,
  ))
    ? "ok"
    : "bad_signature";
}

/**
 * The full receipt check. `entries` must be the log from the receipt's entry
 * to the checkpoint's entry, as the server served them; this function trusts
 * none of it and recomputes each hash.
 *
 * 1. The server key signed the receipt.
 * 2. The server key signed the checkpoint.
 * 3. The entry at `audit_seq` has the hash the receipt names, is a
 *    `report.received` entry for this report, and holds the receipt's payload
 *    hash.
 * 4. The chain from that entry reaches the checkpoint's head hash.
 */
export async function verifyReceipt(
  signed: SignedReceipt,
  keys: readonly ServerKey[],
  checkpoint: SignedCheckpoint | null,
  entries: readonly AuditEntry[],
): Promise<ReceiptCheck> {
  const { receipt } = signed;
  const signature = await verifyReceiptSignature(signed, keys);
  if (signature !== "ok") return { ok: false, reason: signature };
  if (!checkpoint) return { ok: false, reason: "no_checkpoint" };
  if (
    !(await verifySigned(
      checkpoint.checkpoint,
      checkpoint.server_key_id,
      checkpoint.signature,
      keys,
    ))
  )
    return { ok: false, reason: "bad_checkpoint" };
  if (checkpoint.checkpoint.seq < receipt.audit_seq)
    return { ok: false, reason: "not_yet_covered" };

  const first = entries[0];
  if (!first || first.seq !== receipt.audit_seq)
    return { ok: false, reason: "entry_missing" };
  if (
    first.entry_hash !== receipt.audit_entry_hash ||
    first.event_type !== "report.received" ||
    first.subject_id !== receipt.report_id ||
    first.payload["payload_sha256"] !== receipt.payload_sha256
  )
    return { ok: false, reason: "entry_mismatch" };

  const chain = await verifyChain(entries, first.seq, first.prev_hash);
  if (
    !chain.ok ||
    entries.length !== checkpoint.checkpoint.seq - receipt.audit_seq + 1 ||
    chain.head_hash !== checkpoint.checkpoint.head_hash
  )
    return { ok: false, reason: "chain_broken" };
  return { ok: true, checkpoint: checkpoint.checkpoint };
}

/** Twelve hex characters in three groups, for a person to compare by eye. */
export function shortFingerprint(hex: string): string {
  const head = hex.slice(0, 12).toUpperCase();
  return `${head.slice(0, 4)} ${head.slice(4, 8)} ${head.slice(8, 12)}`;
}

// --- A receipt as text, for the QR code and for pasting ---

/** The compact form: base64url of the canonical JSON of `{receipt, signature}`. */
export function encodeSignedReceipt(signed: SignedReceipt): string {
  return toBase64Url(utf8Bytes(canonicalJson(signed)));
}

/**
 * Reads a receipt from pasted text: the JSON itself, the compact form, or a
 * verify link that carries the compact form after `#`. Null when none fits.
 */
export function decodeSignedReceipt(text: string): SignedReceipt | null {
  let candidate = text.trim();
  const hash = candidate.lastIndexOf("#");
  if (!candidate.startsWith("{") && hash >= 0)
    candidate = candidate.slice(hash + 1);
  let json: unknown;
  try {
    if (candidate.startsWith("{")) {
      json = JSON.parse(candidate);
    } else {
      const bytes = fromBase64Url(candidate);
      if (!bytes) return null;
      json = JSON.parse(
        new TextDecoder("utf-8", { fatal: true }).decode(bytes),
      );
    }
  } catch {
    return null;
  }
  const parsed = signedReceiptSchema.safeParse(json);
  return parsed.success ? parsed.data : null;
}

// --- Fetching what a receipt check needs ---

export interface ReceiptEvidence {
  keys: ServerKey[];
  checkpoint: SignedCheckpoint | null;
  /** The log from the receipt's entry to the checkpoint's entry. */
  entries: AuditEntry[];
}

/**
 * Reads the public keys, the latest checkpoint and the log entries between
 * the receipt and that checkpoint from an API. `base` is the API's address
 * with no trailing slash, or "" for the page's own origin. The caller then
 * runs `verifyReceipt` over the result and trusts none of it unchecked.
 */
export async function fetchReceiptEvidence(
  base: string,
  signed: SignedReceipt,
  fetchImpl: typeof fetch = fetch,
): Promise<ReceiptEvidence> {
  const get = async (path: string): Promise<unknown> => {
    const response = await fetchImpl(`${base}${path}`, {
      headers: { Accept: "application/json" },
    });
    if (!response.ok) throw new Error(`request failed: ${response.status}`);
    return response.json();
  };
  const keys = serverKeysSchema.parse(await get("/v1/keys")).keys;
  const checkpoint = latestCheckpointSchema.parse(
    await get("/v1/checkpoint"),
  ).checkpoint;
  const entries: AuditEntry[] = [];
  if (checkpoint) {
    const last = checkpoint.checkpoint.seq;
    for (
      let from = signed.receipt.audit_seq;
      from <= last;
      from += MAX_AUDIT_PAGE
    ) {
      const to = Math.min(from + MAX_AUDIT_PAGE - 1, last);
      const page = auditEntriesSchema.parse(
        await get(`/v1/audit/entries?from=${from}&to=${to}`),
      );
      entries.push(...page.entries);
    }
  }
  return { keys, checkpoint, entries };
}
