import { useSyncExternalStore } from "react";

// Service worker registration and the update flow. A new version waits until
// the observer agrees: the page asks, then tells the waiting worker to take
// over and reloads. Queued reports live in IndexedDB, so a reload keeps each
// one.

let waiting: ServiceWorker | null = null;
const listeners = new Set<() => void>();

function setWaiting(worker: ServiceWorker | null): void {
  waiting = worker;
  listeners.forEach((listener) => listener());
}

export function registerServiceWorker(): void {
  // Production builds only: the dev server has no built worker to serve.
  if (!import.meta.env.PROD || !("serviceWorker" in navigator)) return;
  const hadController = navigator.serviceWorker.controller !== null;
  let reloading = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    // The first install claims the page: no reload needed then.
    if (!hadController || reloading) return;
    reloading = true;
    location.reload();
  });
  window.addEventListener("load", () => {
    void navigator.serviceWorker
      .register("/sw.js", { scope: "/" })
      .then((registration) => {
        if (registration.waiting && navigator.serviceWorker.controller)
          setWaiting(registration.waiting);
        registration.addEventListener("updatefound", () => {
          const incoming = registration.installing;
          incoming?.addEventListener("statechange", () => {
            if (
              incoming.state === "installed" &&
              navigator.serviceWorker.controller
            )
              setWaiting(incoming);
          });
        });
      })
      .catch(() => undefined);
  });
}

/** True when a new version is installed and waits for the observer's go-ahead. */
export function useUpdateReady(): boolean {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => waiting !== null,
  );
}

export function applyUpdate(): void {
  waiting?.postMessage({ type: "ps:skip-waiting" });
}
