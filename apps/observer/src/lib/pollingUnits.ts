import {
  decodePollingUnits,
  pollingUnitListSchema,
  POLLING_UNIT_FIELDS,
  type PollingUnit,
} from "@plainsight/shared";
import { fetchPollingUnits } from "./api.js";
import { browserStore, readJson, type KeyValueStore } from "./storage.js";

// The 900 fictional polling units. Downloaded once, kept on the phone and
// filtered here, so choosing a unit needs no network after the first load.
// The observer picks a unit from this list: the app asks for no location.

const LIST_KEY = "ps.units.v1";
const CHOSEN_KEY = "ps.unit.chosen.v1";

interface CachedList {
  etag: string | null;
  list: unknown;
}

function readCache(
  store: KeyValueStore,
): { etag: string | null; units: PollingUnit[] } | null {
  const cached = readJson(store, LIST_KEY) as CachedList | null;
  if (!cached || typeof cached !== "object") return null;
  const parsed = pollingUnitListSchema.safeParse(cached.list);
  if (!parsed.success) return null;
  return {
    etag: typeof cached.etag === "string" ? cached.etag : null,
    units: decodePollingUnits(parsed.data),
  };
}

/** The list from the server, or the copy on the phone when the network fails. */
export async function loadPollingUnits(
  store: KeyValueStore = browserStore,
): Promise<PollingUnit[]> {
  const cached = readCache(store);
  try {
    const result = await fetchPollingUnits(cached?.etag ?? null);
    if (!result.changed) {
      if (cached) return cached.units;
      // The browser held a copy we do not: ask again without the tag.
      const again = await fetchPollingUnits(null);
      if (!again.changed) throw new Error("no polling unit list");
      return decodePollingUnits(again.list);
    }
    store.set(
      LIST_KEY,
      JSON.stringify({ etag: result.etag, list: result.list }),
    );
    return decodePollingUnits(result.list);
  } catch (error) {
    if (cached) return cached.units;
    throw error;
  }
}

export function getChosenUnit(
  store: KeyValueStore = browserStore,
): PollingUnit | null {
  const value = readJson(store, CHOSEN_KEY);
  if (!value || typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  const unit = {} as PollingUnit;
  for (const field of POLLING_UNIT_FIELDS) {
    const cell = record[field];
    if (typeof cell !== "string") return null;
    unit[field] = cell;
  }
  return unit;
}

export function setChosenUnit(
  unit: PollingUnit,
  store: KeyValueStore = browserStore,
): void {
  store.set(CHOSEN_KEY, JSON.stringify(unit));
}

/** Short label for cards and lists, for example "SIM-00317 · Kano L1-W1". */
export function unitLabel(unit: Pick<PollingUnit, "pu_id" | "ward">): string {
  return `${unit.pu_id} · ${unit.ward}`;
}

const sorted = (values: Iterable<string>): string[] =>
  [...new Set(values)].sort((a, b) =>
    a.localeCompare(b, "en", { numeric: true }),
  );

export function statesOf(units: readonly PollingUnit[]): string[] {
  return sorted(units.map((unit) => unit.state));
}

export function lgasOf(units: readonly PollingUnit[], state: string): string[] {
  return sorted(
    units.filter((unit) => unit.state === state).map((unit) => unit.lga),
  );
}

export function wardsOf(
  units: readonly PollingUnit[],
  state: string,
  lga: string,
): string[] {
  return sorted(
    units
      .filter((unit) => unit.state === state && unit.lga === lga)
      .map((unit) => unit.ward),
  );
}

export interface UnitFilter {
  state?: string | null;
  lga?: string | null;
  ward?: string | null;
  /** Free text: matches the id, ward, LGA or state. "317" finds SIM-00317. */
  query?: string;
}

export function filterUnits(
  units: readonly PollingUnit[],
  filter: UnitFilter,
  limit = 50,
): PollingUnit[] {
  const words = (filter.query ?? "")
    .toLowerCase()
    .split(/\s+/)
    .filter((word) => word.length > 0);
  const out: PollingUnit[] = [];
  for (const unit of units) {
    if (filter.state && unit.state !== filter.state) continue;
    if (filter.lga && unit.lga !== filter.lga) continue;
    if (filter.ward && unit.ward !== filter.ward) continue;
    if (words.length > 0) {
      const haystack =
        `${unit.pu_id} ${unit.ward} ${unit.lga} ${unit.state}`.toLowerCase();
      if (!words.every((word) => haystack.includes(word))) continue;
    }
    out.push(unit);
    if (out.length >= limit) break;
  }
  return out;
}
