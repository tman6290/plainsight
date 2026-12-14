// In-memory rate limits. They key on a device id or a username, never on a
// client address: the API reads no address at all (S3.5, S5.1). Per-address
// limits belong to the proxy (prompt 08). One API process holds the counters,
// which fits the prototype; a restart clears them.

const MAX_KEYS = 10_000;

export interface WindowLimiter {
  /** Counts one event for the key. False once the key is over its limit. */
  take(key: string): boolean;
}

/** A fixed window of one minute per key. */
export function createWindowLimiter(
  perMinute: number,
  now: () => number = Date.now,
): WindowLimiter {
  const windows = new Map<string, { start: number; count: number }>();
  return {
    take(key) {
      const at = now();
      let entry = windows.get(key);
      if (!entry || at - entry.start >= 60_000) {
        if (windows.size >= MAX_KEYS) {
          for (const [other, value] of windows)
            if (at - value.start >= 60_000) windows.delete(other);
          if (windows.size >= MAX_KEYS) windows.clear();
        }
        entry = { start: at, count: 0 };
        windows.set(key, entry);
      }
      entry.count += 1;
      return entry.count <= perMinute;
    },
  };
}

export interface FailureTracker {
  /** Seconds until the key may try again, or 0. */
  lockedFor(key: string): number;
  fail(key: string): void;
  clear(key: string): void;
}

/**
 * A growing delay after repeated failures (S2.3). The first `free` failures
 * cost nothing. Each one after that doubles a lock that starts at 30 seconds
 * and stops at 15 minutes. An hour without a failure forgets the count.
 */
export function createFailureTracker(
  free = 5,
  now: () => number = Date.now,
): FailureTracker {
  const BASE_MS = 30_000;
  const MAX_MS = 15 * 60_000;
  const FORGET_MS = 60 * 60_000;
  const entries = new Map<
    string,
    { failures: number; last: number; lockedUntil: number }
  >();
  return {
    lockedFor(key) {
      const entry = entries.get(key);
      if (!entry) return 0;
      const left = entry.lockedUntil - now();
      return left > 0 ? Math.ceil(left / 1000) : 0;
    },
    fail(key) {
      const at = now();
      let entry = entries.get(key);
      if (!entry || at - entry.last > FORGET_MS) {
        if (entries.size >= MAX_KEYS) entries.clear();
        entry = { failures: 0, last: at, lockedUntil: 0 };
        entries.set(key, entry);
      }
      entry.failures += 1;
      entry.last = at;
      if (entry.failures >= free) {
        const lock = Math.min(MAX_MS, BASE_MS * 2 ** (entry.failures - free));
        entry.lockedUntil = at + lock;
      }
    },
    clear(key) {
      entries.delete(key);
    },
  };
}
