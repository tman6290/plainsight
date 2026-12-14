import { useSyncExternalStore } from "react";

// A tiny router on location.pathname. Six screens, no library. The receipt
// and verify screens read the part after `#`: a report id, or a receipt.

export type Route =
  "/" | "/unit" | "/reports" | "/join" | "/receipt" | "/verify";

const EVENT = "ps:navigate";

function normalise(pathname: string): Route {
  return pathname === "/unit" ||
    pathname === "/reports" ||
    pathname === "/join" ||
    pathname === "/receipt" ||
    pathname === "/verify"
    ? pathname
    : "/";
}

function subscribe(listener: () => void): () => void {
  window.addEventListener("popstate", listener);
  window.addEventListener(EVENT, listener);
  return () => {
    window.removeEventListener("popstate", listener);
    window.removeEventListener(EVENT, listener);
  };
}

function subscribeHash(listener: () => void): () => void {
  const off = subscribe(listener);
  window.addEventListener("hashchange", listener);
  return () => {
    off();
    window.removeEventListener("hashchange", listener);
  };
}

/** The part of the address after `#`, without the `#`. */
export function useFragment(): string {
  return useSyncExternalStore(subscribeHash, () => location.hash.slice(1));
}

export function usePath(): Route {
  return useSyncExternalStore(subscribe, () => normalise(location.pathname));
}

/** `fragment` goes after `#`. It reaches no server. */
export function navigate(to: Route, replace = false, fragment = ""): void {
  const target = fragment ? `${to}#${fragment}` : to;
  if (
    location.pathname !== to ||
    location.hash !== (fragment && `#${fragment}`)
  ) {
    if (replace) history.replaceState(null, "", target);
    else history.pushState(null, "", target);
  }
  window.dispatchEvent(new Event(EVENT));
}
