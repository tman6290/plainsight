import { idbDelete, idbGet, idbGetAll, idbPut } from "./idb.js";

// The offline queue. The page and the service worker both run `flushQueue`,
// so this file imports nothing from React and nothing that touches `window`.
//
// A queued report is signed once, when the observer saves it. Each retry
// sends the same bytes, so the server's duplicate rule makes a retry safe
// after a lost response (S4.2).

export interface QueueEntry {
  report_id: string;
  /** The canonical payload, exactly as signed. */
  payload: string;
  /** The device signature over `payload`, base64url. */
  signature: string;
  audio: Blob | null;
  attempts: number;
  /** Epoch milliseconds. The queue leaves the entry alone until then. */
  next_try_at: number;
  /** Set when the server refused the report and a retry cannot help by itself. */
  error_code: string | null;
}

/**
 * What the phone keeps once a report is confirmed: the server's signed
 * receipt. Ids, hashes and a time. No text, no audio (S5.3).
 */
export interface Ack {
  report_id: string;
  payload_sha256: string;
  received_at: string;
  /**
   * `{receipt, signature}` as the server sent it. The receipt screen checks
   * its shape and its signature. Absent on a report confirmed before receipts
   * existed.
   */
  receipt?: unknown;
  /**
   * False when the receipt's hash is not the hash of the bytes this phone
   * sent: the server acknowledged something else.
   */
  receipt_matches?: boolean;
}

/** Lower-case hex SHA-256 of a string's UTF-8 bytes. No imports: the service worker shares this file. */
async function sha256HexOfText(text: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(text),
  );
  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}

export interface QueueStore {
  put(entry: QueueEntry): Promise<void>;
  get(reportId: string): Promise<QueueEntry | undefined>;
  all(): Promise<QueueEntry[]>;
  remove(reportId: string): Promise<void>;
  putAck(ack: Ack): Promise<void>;
  acks(): Promise<Ack[]>;
}

export const idbQueueStore: QueueStore = {
  put: (entry) => idbPut("queue", entry.report_id, entry),
  get: (reportId) => idbGet<QueueEntry>("queue", reportId),
  all: () => idbGetAll<QueueEntry>("queue"),
  remove: (reportId) => idbDelete("queue", reportId),
  putAck: (ack) => idbPut("acks", ack.report_id, ack),
  acks: () => idbGetAll<Ack>("acks"),
};

/** A queue in memory, for tests. */
export function memoryQueueStore(): QueueStore {
  const entries = new Map<string, QueueEntry>();
  const acks = new Map<string, Ack>();
  return {
    put: async (entry) => void entries.set(entry.report_id, { ...entry }),
    get: async (reportId) => entries.get(reportId),
    all: async () => [...entries.values()],
    remove: async (reportId) => void entries.delete(reportId),
    putAck: async (ack) => void acks.set(ack.report_id, ack),
    acks: async () => [...acks.values()],
  };
}

export type SendResult =
  | { kind: "sent"; ack: Ack }
  /** No answer, a timeout, a busy or failing server: try again later. */
  | { kind: "transient"; code: string }
  /** The server refused the report. Sending the same bytes again gets the same answer. */
  | { kind: "refused"; status: number; code: string };

export type Sender = (entry: QueueEntry) => Promise<SendResult>;

/** Posts one queued report. Plain fetch, so the service worker can use it. */
export const sendEntry: Sender = async (entry) => {
  const form = new FormData();
  form.set("payload", entry.payload);
  form.set("signature", entry.signature);
  if (entry.audio) form.set("audio", entry.audio, "clip");
  let response: Response;
  try {
    response = await fetch("/v1/reports", {
      method: "POST",
      body: form,
      credentials: "omit",
      referrerPolicy: "no-referrer",
    });
  } catch {
    return { kind: "transient", code: "network" };
  }
  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    // Not JSON: a proxy error page, or a cut connection.
  }
  if (response.ok) {
    const answer = body as {
      report?: Partial<Ack>;
      receipt?: { report_id?: unknown; payload_sha256?: unknown };
      signature?: unknown;
    } | null;
    const report = answer?.report;
    if (
      report &&
      typeof report.report_id === "string" &&
      typeof report.payload_sha256 === "string" &&
      typeof report.received_at === "string"
    ) {
      const ack: Ack = {
        report_id: report.report_id,
        payload_sha256: report.payload_sha256,
        received_at: report.received_at,
      };
      const receipt = answer?.receipt;
      if (receipt && typeof answer.signature === "string") {
        ack.receipt = { receipt, signature: answer.signature };
        // The receipt must name this report and the bytes this phone signed.
        ack.receipt_matches =
          receipt.report_id === entry.report_id &&
          receipt.payload_sha256 === (await sha256HexOfText(entry.payload));
      }
      return { kind: "sent", ack };
    }
    return { kind: "transient", code: "bad_response" };
  }
  const code = (body as { error?: { code?: unknown } } | null)?.error?.code;
  const named = typeof code === "string" ? code : "bad_response";
  const status = response.status;
  if (status === 408 || status === 429 || status >= 500)
    return { kind: "transient", code: named };
  return { kind: "refused", status, code: named };
};

const BASE_DELAY_MS = 5_000;
const MAX_DELAY_MS = 15 * 60_000;

/** Exponential backoff with jitter: between half and all of 5 s, 10 s, 20 s … 15 min. */
export function backoffMs(attempts: number, random: () => number): number {
  const ceiling = Math.min(
    MAX_DELAY_MS,
    BASE_DELAY_MS * 2 ** Math.max(0, attempts - 1),
  );
  return Math.round(ceiling * (0.5 + random() / 2));
}

export interface FlushDeps {
  store: QueueStore;
  send: Sender;
  now: () => number;
  random?: () => number;
  /** Called before each send, so the page can show "Sending". */
  onSending?: (reportId: string) => void;
}

export interface FlushOptions {
  /** Send these ids now, whatever their backoff or earlier refusal. */
  force?: readonly string[];
  /** Ignore each entry's backoff: the network just came back. */
  ignoreBackoff?: boolean;
}

export interface FlushSummary {
  sent: number;
  /** Entries still waiting for a later try. */
  waiting: number;
  refused: number;
}

/**
 * Sends each due report, oldest first. A confirmed report leaves the queue
 * with its audio and text, and its ack stays. One at a time: observers work
 * on 2G and 3G.
 */
export async function flushQueue(
  deps: FlushDeps,
  options: FlushOptions = {},
): Promise<FlushSummary> {
  const random = deps.random ?? Math.random;
  const force = new Set(options.force ?? []);
  const entries = (await deps.store.all()).sort((a, b) =>
    a.report_id < b.report_id ? -1 : 1,
  );
  const summary: FlushSummary = { sent: 0, waiting: 0, refused: 0 };
  let offline = false;
  for (const entry of entries) {
    const forced = force.has(entry.report_id);
    if (entry.error_code !== null && !forced) {
      summary.refused += 1;
      continue;
    }
    const due = options.ignoreBackoff || entry.next_try_at <= deps.now();
    if (offline || (!due && !forced)) {
      summary.waiting += 1;
      continue;
    }
    deps.onSending?.(entry.report_id);
    const result = await deps.send(entry);
    if (result.kind === "sent") {
      // The ack first: a crash between the two writes leaves a duplicate
      // send, which is safe, and never a lost report.
      await deps.store.putAck(result.ack);
      await deps.store.remove(entry.report_id);
      summary.sent += 1;
    } else if (result.kind === "transient") {
      const attempts = entry.attempts + 1;
      await deps.store.put({
        ...entry,
        attempts,
        error_code: null,
        next_try_at: deps.now() + backoffMs(attempts, random),
      });
      summary.waiting += 1;
      // No answer at all: the rest would fail the same way.
      if (result.code === "network") offline = true;
    } else {
      await deps.store.put({
        ...entry,
        attempts: entry.attempts + 1,
        error_code: result.code,
      });
      summary.refused += 1;
    }
  }
  return summary;
}

/** The Web Locks name both the page and the service worker take before a flush. */
export const FLUSH_LOCK = "ps-flush";
/** The Background Sync tag. */
export const SYNC_TAG = "ps-flush";

/**
 * Runs one flush at a time across the page and the service worker, where the
 * browser has Web Locks. Without them two flushes may overlap, and the
 * duplicate rule keeps that safe.
 */
export function withFlushLock<T>(work: () => Promise<T>): Promise<T> {
  const locks = (globalThis.navigator as Navigator | undefined)?.locks;
  if (!locks) return work();
  return locks.request(FLUSH_LOCK, work) as Promise<T>;
}
