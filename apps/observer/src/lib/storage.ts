// A thin wrapper over localStorage. Safari in private mode, or a full disk,
// makes storage throw; the app then works without memory in place of crashing.
//
// Rule (S7.6, and S5.3 from prompt 04): nothing secret and no report text or
// audio goes in here. Only the chosen polling unit, the cached unit list and
// the status of filed reports.

export interface KeyValueStore {
  get(key: string): string | null;
  set(key: string, value: string): void;
}

export const browserStore: KeyValueStore = {
  get(key) {
    try {
      return globalThis.localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  set(key, value) {
    try {
      globalThis.localStorage.setItem(key, value);
    } catch {
      // Storage is unavailable or full. Carry on without it.
    }
  },
};

export function readJson(store: KeyValueStore, key: string): unknown {
  const raw = store.get(key);
  if (raw === null) return null;
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return null;
  }
}
