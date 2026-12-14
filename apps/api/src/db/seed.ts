import { readFile } from "node:fs/promises";
import type { Pool } from "pg";
import {
  POLLING_UNIT_FIELDS,
  PU_ID_PATTERN,
  type PollingUnit,
} from "@plainsight/shared";

// Loads the organisers' fictional polling units (data/starter, CC BY 4.0).
// Only the seven columns the app uses. registered_voters and the rest stay out.

export function parsePollingUnitsCsv(csv: string): PollingUnit[] {
  // The starter file uses CRLF line endings and no quoted fields.
  if (csv.includes('"'))
    throw new Error("Unexpected quoted field in the polling units CSV");
  const lines = csv.split(/\r?\n/).filter((line) => line.length > 0);
  const header = (lines.shift() ?? "").split(",");
  const columns = POLLING_UNIT_FIELDS.map((field) => {
    const index = header.indexOf(field);
    if (index < 0)
      throw new Error(`The polling units CSV lacks the column ${field}`);
    return index;
  });
  return lines.map((line, lineIndex) => {
    const cells = line.split(",");
    if (cells.length !== header.length) {
      throw new Error(
        `Row ${lineIndex + 2} has ${cells.length} cells, expected ${header.length}`,
      );
    }
    const unit = {} as PollingUnit;
    POLLING_UNIT_FIELDS.forEach((field, i) => {
      unit[field] = (cells[columns[i] ?? -1] ?? "").trim();
    });
    if (!PU_ID_PATTERN.test(unit.pu_id)) {
      throw new Error(
        `Row ${lineIndex + 2}: ${unit.pu_id} is not a SIM-##### id`,
      );
    }
    return unit;
  });
}

export async function seedPollingUnits(
  pool: Pool,
  csvPath: string,
): Promise<number> {
  const units = parsePollingUnitsCsv(await readFile(csvPath, "utf8"));
  const column = (field: keyof PollingUnit) => units.map((unit) => unit[field]);
  await pool.query(
    `INSERT INTO polling_units (pu_id, zone, state, lga, ward, settlement, network_coverage)
     SELECT * FROM unnest($1::text[], $2::text[], $3::text[], $4::text[], $5::text[], $6::text[], $7::text[])
     ON CONFLICT (pu_id) DO UPDATE SET
       zone = EXCLUDED.zone, state = EXCLUDED.state, lga = EXCLUDED.lga, ward = EXCLUDED.ward,
       settlement = EXCLUDED.settlement, network_coverage = EXCLUDED.network_coverage`,
    POLLING_UNIT_FIELDS.map((field) => column(field)),
  );
  const count = await pool.query<{ n: string }>(
    "SELECT count(*) AS n FROM polling_units",
  );
  return Number(count.rows[0]?.n ?? 0);
}
