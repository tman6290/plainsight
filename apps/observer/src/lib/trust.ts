import { useSyncExternalStore } from "react";
import {
  checkpointConflict,
  fetchReceiptEvidence,
  latestCheckpointSchema,
  serverKeySchema,
  serverKeysSchema,
  signedCheckpointSchema,
  signedReceiptSchema,
  verifyReceipt,
  verifyReceiptSignature,
  verifySigned,
  type Checkpoint,
  type ServerKey,
  type SignedCheckpoint,
  type SignedReceipt,
} from "@plainsight/shared";
import { idbGet, idbGetAll, idbPut } from "./idb.js";
import { idbQueueStore, type Ack } from "./queue.js";

// What the phone keeps so it can check the server's word later
// (docs/ARCHITECTURE.md section 3.2, S4.8):
// - the server's public keys, cached the first time the phone sees them, so a
//   receipt's signature verifies with no network;
// - each checkpoint the phone has seen. A new checkpoint that contradicts a
//   kept one means someone rewrote the log, and the app says so.
// None of it is secret, and none of it holds report text.

export interface TrustStore {
  keys(): Promise<ServerKey[]>;
  putKeys(keys: ServerKey[]): Promise<void>;
  checkpoints(): Promise<SignedCheckpoint[]>;
  putCheckpoint(checkpoint: SignedCheckpoint): Promise<void>;
  warning(): Promise<CheckpointWarning | null>;
  putWarning(warning: CheckpointWarning): Promise<void>;
}

/** Kept until the observer has seen it: the log changed under a checkpoint. */
export interface CheckpointWarning {
  kind: "fork" | "rollback";
  seq: number;
  /** When this phone noticed. */
  noticed_at: string;
}

const parseList = <T>(
  value: unknown,
  parse: (item: unknown) => T | null,
): T[] =>
  Array.isArray(value)
    ? value.map(parse).filter((item): item is T => item !== null)
    : [];

export const idbTrustStore: TrustStore = {
  keys: async () =>
    parseList(await idbGet<unknown>("trust", "keys"), (item) => {
      const parsed = serverKeySchema.safeParse(item);
      return parsed.success ? parsed.data : null;
    }),
  putKeys: (keys) => idbPut("trust", "keys", keys),
  checkpoints: async () =>
    parseList(await idbGetAll<unknown>("checkpoints"), (item) => {
      const parsed = signedCheckpointSchema.safeParse(item);
      return parsed.success ? parsed.data : null;
    }),
  // Keyed by position and hash, so two checkpoints that disagree both stay.
  putCheckpoint: (item) =>
    idbPut(
      "checkpoints",
      `${item.checkpoint.seq}:${item.checkpoint.head_hash}`,
      item,
    ),
  warning: async () =>
    (await idbGet<CheckpointWarning>("trust", "warning")) ?? null,
  putWarning: (warning) => idbPut("trust", "warning", warning),
};

/** A store in memory, for tests. */
export function memoryTrustStore(): TrustStore {
  let keys: ServerKey[] = [];
  const checkpoints = new Map<string, SignedCheckpoint>();
  let warning: CheckpointWarning | null = null;
  return {
    keys: async () => keys,
    putKeys: async (next) => void (keys = next),
    checkpoints: async () => [...checkpoints.values()],
    putCheckpoint: async (item) =>
      void checkpoints.set(
        `${item.checkpoint.seq}:${item.checkpoint.head_hash}`,
        item,
      ),
    warning: async () => warning,
    putWarning: async (next) => void (warning = next),
  };
}

export interface TrustDeps {
  store: TrustStore;
  fetch: typeof fetch;
  now: () => Date;
}

/**
 * The keys this phone trusts. A key the phone already holds is never replaced
 * by what the server says later; a key id it has not seen is added.
 */
export function mergeKeys(
  held: readonly ServerKey[],
  served: readonly ServerKey[],
): ServerKey[] {
  const ids = new Set(held.map((key) => key.server_key_id));
  return [...held, ...served.filter((key) => !ids.has(key.server_key_id))];
}

async function getJson(deps: TrustDeps, path: string): Promise<unknown> {
  const response = await deps.fetch(path, {
    credentials: "omit",
    referrerPolicy: "no-referrer",
    headers: { Accept: "application/json" },
  });
  if (!response.ok) throw new Error(`request failed: ${response.status}`);
  return response.json();
}

/** Fetches the server's keys and adds the new ones to the cache. */
export async function refreshKeys(deps: TrustDeps): Promise<ServerKey[]> {
  const served = serverKeysSchema.parse(await getJson(deps, "/v1/keys")).keys;
  const merged = mergeKeys(await deps.store.keys(), served);
  await deps.store.putKeys(merged);
  return merged;
}

/** Stores a checkpoint, after comparing it with the ones already kept. */
async function keepCheckpoint(
  deps: TrustDeps,
  item: SignedCheckpoint,
): Promise<CheckpointWarning | null> {
  const held = (await deps.store.checkpoints()).map(
    (kept): Checkpoint => kept.checkpoint,
  );
  const conflict = checkpointConflict(held, item.checkpoint);
  await deps.store.putCheckpoint(item);
  if (conflict.kind === "none") return null;
  const warning: CheckpointWarning = {
    kind: conflict.kind,
    seq: conflict.seq,
    noticed_at: deps.now().toISOString(),
  };
  await deps.store.putWarning(warning);
  return warning;
}

export type SyncResult =
  | { kind: "ok"; checkpoint: SignedCheckpoint | null }
  | { kind: "conflict"; warning: CheckpointWarning }
  /** The checkpoint's signature did not verify. Nothing was stored. */
  | { kind: "bad_signature" }
  | { kind: "offline" };

/**
 * Run when the phone syncs: refresh the keys, fetch the latest checkpoint,
 * verify it, compare it with the kept ones and keep it (S4.8).
 */
export async function syncCheckpoint(deps: TrustDeps): Promise<SyncResult> {
  let keys: ServerKey[];
  let latest: SignedCheckpoint | null;
  try {
    keys = await refreshKeys(deps);
    latest = latestCheckpointSchema.parse(
      await getJson(deps, "/v1/checkpoint"),
    ).checkpoint;
  } catch {
    return { kind: "offline" };
  }
  if (!latest) return { kind: "ok", checkpoint: null };
  const signed = await verifySigned(
    latest.checkpoint,
    latest.server_key_id,
    latest.signature,
    keys,
  );
  if (!signed) return { kind: "bad_signature" };
  const warning = await keepCheckpoint(deps, latest);
  return warning
    ? { kind: "conflict", warning }
    : { kind: "ok", checkpoint: latest };
}

export type ReceiptStatus =
  /** Signature, log entry and chain to a checkpoint all verified. */
  | { kind: "verified"; checkpoint: Checkpoint; keyFromServer: boolean }
  /** The signature is valid; the rest needs network. */
  | { kind: "signature_only" }
  /** The signature is valid; no checkpoint covers the entry yet. */
  | { kind: "awaiting_checkpoint" }
  /** The phone holds no key for this receipt and cannot reach the server. */
  | { kind: "no_key" }
  /** The receipt does not match the public log, or its signature fails. */
  | { kind: "failed"; reason: string };

/**
 * Checks a receipt. Step 1 needs no network once the key is cached: the
 * server key signed it. Steps 2 and 3 read the public log: the entry at the
 * receipt's position matches, and the chain from it reaches a signed
 * checkpoint. The phone recomputes each hash itself.
 */
export async function checkReceipt(
  deps: TrustDeps,
  signed: SignedReceipt,
  online = true,
): Promise<ReceiptStatus> {
  const held = await deps.store.keys();
  const heldKey = held.some(
    (key) => key.server_key_id === signed.receipt.server_key_id,
  );
  if (heldKey) {
    const offline = await verifyReceiptSignature(signed, held);
    if (offline !== "ok") return { kind: "failed", reason: offline };
  }
  if (!online) return heldKey ? { kind: "signature_only" } : { kind: "no_key" };

  let evidence: Awaited<ReturnType<typeof fetchReceiptEvidence>>;
  try {
    evidence = await fetchReceiptEvidence("", signed, (input, init) =>
      deps.fetch(input, {
        ...init,
        credentials: "omit",
        referrerPolicy: "no-referrer",
      }),
    );
  } catch {
    return heldKey ? { kind: "signature_only" } : { kind: "no_key" };
  }
  // Keys this phone already holds win over what the server serves now.
  const keys = mergeKeys(held, evidence.keys);
  const result = await verifyReceipt(
    signed,
    keys,
    evidence.checkpoint,
    evidence.entries,
  );
  if (!result.ok) {
    if (
      result.reason === "no_checkpoint" ||
      result.reason === "not_yet_covered"
    )
      return { kind: "awaiting_checkpoint" };
    return { kind: "failed", reason: result.reason };
  }
  if (evidence.checkpoint) {
    const warning = await keepCheckpoint(deps, evidence.checkpoint);
    if (warning)
      return { kind: "failed", reason: `checkpoint_${warning.kind}` };
  }
  return {
    kind: "verified",
    checkpoint: result.checkpoint,
    keyFromServer: !heldKey,
  };
}

// --- The app's own instances ---

export const browserTrust: TrustDeps = {
  store: idbTrustStore,
  fetch: (input, init) => fetch(input, init),
  now: () => new Date(),
};

/** The receipt this phone holds for a report, or null. */
export async function storedReceipt(
  reportId: string,
  acks: () => Promise<Ack[]> = idbQueueStore.acks,
): Promise<SignedReceipt | null> {
  const ack = (await acks()).find((item) => item.report_id === reportId);
  const parsed = signedReceiptSchema.safeParse(ack?.receipt);
  return parsed.success ? parsed.data : null;
}

let warningNow: CheckpointWarning | null = null;
const listeners = new Set<() => void>();

function setWarning(next: CheckpointWarning | null): void {
  warningNow = next;
  listeners.forEach((listener) => listener());
}

/** Run at app start, when the network returns and after a report is sent. */
export async function syncTrust(deps: TrustDeps = browserTrust): Promise<void> {
  try {
    const result = await syncCheckpoint(deps);
    if (result.kind === "conflict") setWarning(result.warning);
    else if (warningNow === null) setWarning(await deps.store.warning());
  } catch {
    // Storage is unavailable. The next sync tries again.
  }
}

/** The checkpoint warning, if this phone has ever noticed a conflict. */
export function useCheckpointWarning(): CheckpointWarning | null {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => warningNow,
  );
}
