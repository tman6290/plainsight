import { useSyncExternalStore } from "react";
import {
  canonicalJson,
  sha256Hex,
  uuidv7,
  type InputMode,
  type LanguageCode,
  type PollingUnit,
  type ReportPayloadV1,
} from "@plainsight/shared";
import { getDeviceState, type Device } from "./device.js";
import { unitLabel } from "./pollingUnits.js";
import {
  flushQueue,
  idbQueueStore,
  sendEntry,
  SYNC_TAG,
  withFlushLock,
  type QueueStore,
  type Sender,
} from "./queue.js";
import { browserStore, readJson, type KeyValueStore } from "./storage.js";

// The one door a report leaves through. A saved report is signed with the
// device key and put in the offline queue (IndexedDB). The queue sends when
// the app opens, when the network returns, after each new report, on a timer
// with backoff, and through Background Sync where the browser has it.
//
// What the phone remembers about a filed report (localStorage): its id, the
// polling unit, the time, the mode, the status. Never the text, never the
// audio. Those wait in the queue and leave it once the server confirms the
// report (S5.3).

export type OutboxStatus = "waiting" | "sending" | "sent" | "failed";

export interface OutboxItem {
  report_id: string;
  pu_id: string;
  pu_label: string;
  captured_at: string;
  input_mode: InputMode;
  language_hint: LanguageCode | null;
  /** Length of the voice clip in whole seconds, or null for a typed report. */
  seconds: number | null;
  status: OutboxStatus;
  /** True while the report still sits in the queue and "Try again" can help. */
  can_retry: boolean;
  /** The API's error code for a refused report, for the message catalogue. */
  error_code: string | null;
}

export interface Draft {
  unit: PollingUnit;
  input_mode: InputMode;
  language_hint: LanguageCode | null;
  /** The typed report, or an optional note beside a voice clip. */
  text: string | null;
  audio: { blob: Blob; mime: string; seconds: number } | null;
}

export interface Outbox {
  /**
   * Signs and queues a report, then tries to send it. Resolves with the
   * report's state after that first try; never rejects.
   */
  submit(draft: Draft): Promise<OutboxItem>;
  /** Sends the same report again: same id, same signed bytes. */
  retry(reportId: string): Promise<OutboxItem | null>;
  /** Sends each due report. `ignoreBackoff` for "the network just came back". */
  flush(ignoreBackoff?: boolean): Promise<void>;
  /** Re-reads the queue, for example after the service worker sent from it. */
  refresh(): Promise<void>;
  /** Newest first. */
  list(): readonly OutboxItem[];
  subscribe(listener: () => void): () => void;
}

export interface OutboxDeps {
  store: KeyValueStore;
  queue: QueueStore;
  send: Sender;
  /** The enrolled device, or null before enrolment. */
  device: () => Device | null;
  now: () => Date;
  random?: () => number;
  /** Asks the browser to flush in the background later (Background Sync). */
  requestSync?: () => void;
  /** Runs `flush` again after a delay. The app passes setTimeout. */
  schedule?: (run: () => void, delayMs: number) => void;
}

const ITEMS_KEY = "ps.outbox.v1";
const MAX_ITEMS = 200;
/** Warn the observer once this many reports wait on the phone. */
export const QUEUE_WARNING_SIZE = 20;

/** Refusals that no retry from this phone can fix. */
const FINAL_CODES = new Set([
  "report_conflict",
  "device_revoked",
  "unknown_device",
]);

const STATUSES: readonly string[] = ["waiting", "sending", "sent", "failed"];

function isItem(value: unknown): value is OutboxItem {
  if (!value || typeof value !== "object") return false;
  const item = value as Record<string, unknown>;
  return (
    typeof item.report_id === "string" &&
    typeof item.pu_id === "string" &&
    typeof item.pu_label === "string" &&
    typeof item.captured_at === "string" &&
    (item.input_mode === "voice" || item.input_mode === "text") &&
    typeof item.status === "string" &&
    STATUSES.includes(item.status)
  );
}

export function createOutbox(deps: OutboxDeps): Outbox {
  const listeners = new Set<() => void>();
  const stored = readJson(deps.store, ITEMS_KEY);
  let items: readonly OutboxItem[] = (
    Array.isArray(stored) ? stored : []
  ).filter(isItem);
  let chain: Promise<void> = Promise.resolve();
  let timerAt = 0;

  function commit(next: readonly OutboxItem[]): void {
    items = next.slice(0, MAX_ITEMS);
    deps.store.set(ITEMS_KEY, JSON.stringify(items));
    listeners.forEach((listener) => listener());
  }

  function patch(reportId: string, change: Partial<OutboxItem>): void {
    commit(
      items.map((item) =>
        item.report_id === reportId ? { ...item, ...change } : item,
      ),
    );
  }

  const find = (reportId: string): OutboxItem | null =>
    items.find((item) => item.report_id === reportId) ?? null;

  /** Makes each item's status match the queue and the acks on disk. */
  async function reconcile(): Promise<void> {
    const [entries, acks] = await Promise.all([
      deps.queue.all(),
      deps.queue.acks(),
    ]);
    const queued = new Map(entries.map((entry) => [entry.report_id, entry]));
    const confirmed = new Set(acks.map((ack) => ack.report_id));
    for (const entry of entries) {
      // The server holds other content under this id. The queued copy can
      // never land, so its text and audio leave the phone.
      if (entry.error_code === "report_conflict") {
        await deps.queue.remove(entry.report_id);
        queued.delete(entry.report_id);
      }
    }
    const next = items.map((item): OutboxItem => {
      if (confirmed.has(item.report_id)) {
        return item.status === "sent"
          ? item
          : { ...item, status: "sent", can_retry: false, error_code: null };
      }
      const entry = queued.get(item.report_id);
      if (!entry) {
        if (item.status === "sent" || item.status === "failed") return item;
        // Neither queued nor confirmed: the browser cleared its storage.
        return {
          ...item,
          status: "failed",
          can_retry: false,
          error_code: item.error_code ?? "lost",
        };
      }
      if (entry.error_code !== null) {
        return {
          ...item,
          status: "failed",
          can_retry: !FINAL_CODES.has(entry.error_code),
          error_code: entry.error_code,
        };
      }
      return { ...item, status: "waiting", can_retry: true, error_code: null };
    });
    if (JSON.stringify(next) !== JSON.stringify(items)) commit(next);

    // Wake up for the next retry while the app stays open.
    const due = entries
      .filter((entry) => entry.error_code === null)
      .map((entry) => entry.next_try_at);
    if (due.length > 0 && deps.schedule) {
      const at = Math.min(...due);
      if (at !== timerAt) {
        timerAt = at;
        deps.schedule(
          () => {
            if (timerAt === at) timerAt = 0;
            void flush();
          },
          Math.max(1_000, at - deps.now().getTime()),
        );
      }
    }
  }

  /** One flush at a time in this page, and one at a time across page and service worker. */
  function flush(
    ignoreBackoff = false,
    force: readonly string[] = [],
  ): Promise<void> {
    chain = chain
      .then(() =>
        withFlushLock(async () => {
          await flushQueue(
            {
              store: deps.queue,
              send: deps.send,
              now: () => deps.now().getTime(),
              ...(deps.random ? { random: deps.random } : {}),
              onSending: (reportId) =>
                patch(reportId, { status: "sending", error_code: null }),
            },
            { ignoreBackoff, force },
          );
        }),
      )
      .catch(() => undefined)
      .then(reconcile)
      .catch(() => undefined);
    return chain;
  }

  return {
    async submit(draft) {
      const now = deps.now();
      const base = {
        pu_id: draft.unit.pu_id,
        pu_label: unitLabel(draft.unit),
        captured_at: now.toISOString(),
        input_mode: draft.input_mode,
        language_hint: draft.language_hint,
        seconds: draft.audio ? Math.round(draft.audio.seconds) : null,
      };
      const reportId = uuidv7(now.getTime());
      const failed = (code: string): OutboxItem => ({
        report_id: reportId,
        ...base,
        status: "failed",
        can_retry: false,
        error_code: code,
      });
      const device = deps.device();
      if (!device) return failed("not_enrolled");

      try {
        const text = draft.text?.trim() ? draft.text.trim() : null;
        const audioBytes = draft.audio
          ? await draft.audio.blob.arrayBuffer()
          : null;
        const payload: ReportPayloadV1 = {
          v: 1,
          report_id: reportId,
          device_id: device.device_id,
          pu_id: draft.unit.pu_id,
          captured_at: base.captured_at,
          input_mode: draft.input_mode,
          language_hint: draft.language_hint,
          text,
          audio_sha256: audioBytes ? await sha256Hex(audioBytes) : null,
          audio_mime: draft.audio ? draft.audio.mime : null,
        };
        // Signed once, here. Each later send carries these same bytes.
        const canonical = canonicalJson(payload);
        const signature = await device.sign(canonical);
        await deps.queue.put({
          report_id: reportId,
          payload: canonical,
          signature,
          audio: draft.audio?.blob ?? null,
          attempts: 0,
          next_try_at: 0,
          error_code: null,
        });
      } catch {
        // The phone is full, or the key is gone. Nothing was queued, so the
        // screen keeps the draft and says so.
        return failed("not_saved");
      }

      commit([
        {
          report_id: reportId,
          ...base,
          status: "waiting",
          can_retry: true,
          error_code: null,
        },
        ...items,
      ]);
      deps.requestSync?.();
      await flush(false, [reportId]);
      return find(reportId) ?? failed("lost");
    },

    async retry(reportId) {
      await flush(false, [reportId]);
      return find(reportId);
    },

    flush: (ignoreBackoff = false) => flush(ignoreBackoff),

    refresh() {
      chain = chain.then(reconcile).catch(() => undefined);
      return chain;
    },

    list: () => items,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

let shared: Outbox | null = null;

interface SyncRegistration extends ServiceWorkerRegistration {
  sync?: { register(tag: string): Promise<void> };
}

/** True where the browser can send the queue with the app closed (not on iPhones). */
export function hasBackgroundSync(): boolean {
  return (
    "serviceWorker" in navigator &&
    "SyncManager" in globalThis &&
    typeof ServiceWorkerRegistration !== "undefined" &&
    "sync" in ServiceWorkerRegistration.prototype
  );
}

function requestSync(): void {
  if (!hasBackgroundSync()) return;
  void navigator.serviceWorker.ready
    .then((registration: SyncRegistration) =>
      registration.sync?.register(SYNC_TAG),
    )
    .catch(() => undefined);
}

/** The app's outbox. The first call also wires the triggers that send the queue. */
export function getOutbox(): Outbox {
  if (shared) return shared;
  const outbox = createOutbox({
    store: browserStore,
    queue: idbQueueStore,
    send: sendEntry,
    device: () => {
      const state = getDeviceState();
      return state.status === "ready" ? state.device : null;
    },
    now: () => new Date(),
    requestSync,
    schedule: (run, delayMs) => void setTimeout(run, delayMs),
  });
  shared = outbox;
  // The network came back: try at once, whatever the backoff says.
  window.addEventListener("online", () => void outbox.flush(true));
  // The app came to the front. iPhones have no Background Sync, so this and
  // app start are when their queue sends.
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") void outbox.flush();
  });
  // The service worker sent reports in the background.
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.addEventListener("message", (event) => {
      if ((event.data as { type?: unknown } | null)?.type === "ps:flushed")
        void outbox.refresh();
    });
  }
  // App start.
  void outbox.flush(true);
  return outbox;
}

/** The reports filed from this phone, newest first. Re-renders on each change. */
export function useOutboxItems(
  outbox: Outbox = getOutbox(),
): readonly OutboxItem[] {
  return useSyncExternalStore(outbox.subscribe, outbox.list);
}
