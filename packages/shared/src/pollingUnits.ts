import { z } from "zod";

// The organisers' 900 fictional polling units. The API sends them as rows of
// strings to keep the download small on 2G; the phone filters them locally.

export const POLLING_UNIT_FIELDS = [
  "pu_id",
  "zone",
  "state",
  "lga",
  "ward",
  "settlement",
  "network_coverage",
] as const;

export type PollingUnitField = (typeof POLLING_UNIT_FIELDS)[number];
export type PollingUnit = Record<PollingUnitField, string>;

export const pollingUnitListSchema = z.strictObject({
  fields: z.tuple([
    z.literal("pu_id"),
    z.literal("zone"),
    z.literal("state"),
    z.literal("lga"),
    z.literal("ward"),
    z.literal("settlement"),
    z.literal("network_coverage"),
  ]),
  rows: z.array(z.array(z.string()).length(POLLING_UNIT_FIELDS.length)),
});

export type PollingUnitList = z.infer<typeof pollingUnitListSchema>;

export function encodePollingUnits(
  units: readonly PollingUnit[],
): PollingUnitList {
  return {
    fields: [...POLLING_UNIT_FIELDS],
    rows: units.map((unit) => POLLING_UNIT_FIELDS.map((field) => unit[field])),
  };
}

export function decodePollingUnits(list: PollingUnitList): PollingUnit[] {
  return list.rows.map((row) => {
    const unit = {} as PollingUnit;
    POLLING_UNIT_FIELDS.forEach((field, index) => {
      unit[field] = row[index] ?? "";
    });
    return unit;
  });
}
