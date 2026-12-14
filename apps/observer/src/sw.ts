import {
  flushQueue,
  idbQueueStore,
  sendEntry,
  SYNC_TAG,
  withFlushLock,
} from "./lib/queue.js";

// The observer app's service worker, written by hand: it is short, it has no
// dependency, and a reviewer can read all of it.
//
// It does three jobs:
// 1. Precaches the app shell and fonts, so the app opens with no network.
// 2. Keeps one copy of the polling-unit list (fictional reference data).
// 3. Sends the offline queue through Background Sync where the browser has it.
//
// It caches no other API response: nothing with report content ever enters a
// cache (S7.5).

// The worker's build fills these two in from the files of the app's build
// (vite.sw.config.ts).
declare const __PS_SW_VERSION__: string;
declare const __PS_PRECACHE__: readonly string[];
const VERSION = __PS_SW_VERSION__;
const PRECACHE = __PS_PRECACHE__;

const SHELL_CACHE = `ps-shell-${VERSION}`;
const DATA_CACHE = "ps-data-v1";
const UNITS_URL = "/v1/polling-units";

// Minimal types: the app's tsconfig has the DOM library, not the worker one.
interface ExtendableEventLike extends Event {
  waitUntil(work: Promise<unknown>): void;
}
interface FetchEventLike extends ExtendableEventLike {
  request: Request;
  respondWith(response: Promise<Response>): void;
}
interface SyncEventLike extends ExtendableEventLike {
  tag: string;
}
interface WindowClientLike {
  postMessage(message: unknown): void;
}
interface WorkerScope {
  addEventListener(
    type: "install",
    run: (e: ExtendableEventLike) => void,
  ): void;
  addEventListener(
    type: "activate",
    run: (e: ExtendableEventLike) => void,
  ): void;
  addEventListener(type: "fetch", run: (e: FetchEventLike) => void): void;
  addEventListener(type: "sync", run: (e: SyncEventLike) => void): void;
  addEventListener(type: "message", run: (e: MessageEvent) => void): void;
  skipWaiting(): Promise<void>;
  clients: {
    claim(): Promise<void>;
    matchAll(options: {
      type: "window";
      includeUncontrolled: boolean;
    }): Promise<WindowClientLike[]>;
  };
  location: Location;
}
const worker = self as unknown as WorkerScope;

worker.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(SHELL_CACHE);
      await cache.addAll(
        PRECACHE.map((url) => new Request(url, { cache: "reload" })),
      );
      // Best effort: the list also sits in the app's own storage.
      try {
        const units = await fetch(UNITS_URL, { credentials: "omit" });
        if (units.ok)
          await (await caches.open(DATA_CACHE)).put(UNITS_URL, units);
      } catch {
        // Offline during install. The next online fetch fills it.
      }
    })(),
  );
  // No skipWaiting here: the page asks the observer first (update flow).
});

worker.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys()) {
        if (name.startsWith("ps-shell-") && name !== SHELL_CACHE)
          await caches.delete(name);
      }
      await worker.clients.claim();
    })(),
  );
});

worker.addEventListener("message", (event) => {
  if ((event.data as { type?: unknown } | null)?.type === "ps:skip-waiting")
    void worker.skipWaiting();
});

async function fromShell(request: Request): Promise<Response> {
  const cache = await caches.open(SHELL_CACHE);
  const url = new URL(request.url);
  const hit = await cache.match(url.pathname);
  if (hit) return hit;
  // A screen of the app (/, /unit, /reports, /join): serve the shell.
  if (request.mode === "navigate") {
    const shell = await cache.match("/index.html");
    if (shell) return shell;
  }
  return fetch(request);
}

/** Network first, so the list stays fresh; the cached copy when offline. */
async function pollingUnits(request: Request): Promise<Response> {
  const cache = await caches.open(DATA_CACHE);
  try {
    const response = await fetch(request);
    if (response.status === 200) await cache.put(UNITS_URL, response.clone());
    return response;
  } catch (error) {
    const hit = await cache.match(UNITS_URL);
    if (hit) return hit;
    throw error;
  }
}

worker.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== worker.location.origin) return;
  if (url.pathname === UNITS_URL) {
    event.respondWith(pollingUnits(request));
    return;
  }
  // Every other API call goes straight to the network and is never cached.
  if (url.pathname.startsWith("/v1/")) return;
  event.respondWith(fromShell(request));
});

worker.addEventListener("sync", (event) => {
  if (event.tag !== SYNC_TAG) return;
  event.waitUntil(
    (async () => {
      const summary = await withFlushLock(() =>
        flushQueue(
          { store: idbQueueStore, send: sendEntry, now: Date.now },
          { ignoreBackoff: true },
        ),
      );
      const pages = await worker.clients.matchAll({
        type: "window",
        includeUncontrolled: true,
      });
      for (const page of pages) page.postMessage({ type: "ps:flushed" });
      // A rejected promise asks the browser to run the sync again later.
      if (summary.waiting > 0) throw new Error("reports still waiting");
    })(),
  );
});
