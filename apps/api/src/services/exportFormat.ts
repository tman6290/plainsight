import type { ExportFile, ExportRow } from "@plainsight/shared";

// The two export formats (prompt 06, S5.5). The column list is the whole
// export: no device id, no reviewer, no audio and no original-language text
// can leave through it, because an ExportRow has no such field.

export const EXPORT_COLUMNS = [
  "report_id",
  "pu_id",
  "state",
  "lga",
  "captured_at",
  "received_at",
  "language",
  "text_en",
  "category",
  "severity",
  "review_status",
  "corroboration_count",
  "payload_sha256",
  "audit_seq",
] as const satisfies readonly (keyof ExportRow)[];

/** Columns a CSV adds to each row: the checkpoint a reader checks the hashes against. */
export const CSV_CHECKPOINT_COLUMNS = [
  "names_masked",
  "exported_at",
  "checkpoint_seq",
  "checkpoint_head_hash",
  "checkpoint_issued_at",
  "checkpoint_server_key_id",
  "checkpoint_signature",
] as const;

export const EXPORT_NOTE =
  "Reviewed reports from a prototype run on synthetic data. Each row carries its review status. Name masking misses names: read the text before you share it. A report is an observer's account, checked by a coordinator. It proves nothing by itself.";

/**
 * One CSV cell. Quotes when needed, and a leading apostrophe on a cell that a
 * spreadsheet would run as a formula: report text is untrusted input.
 */
export function csvCell(value: string | number | boolean | null): string {
  if (value === null) return "";
  let text = String(value);
  if (typeof value === "string" && /^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

export function toExportCsv(file: ExportFile): string {
  const tail = [
    file.names_masked,
    file.exported_at,
    file.checkpoint?.checkpoint.seq ?? null,
    file.checkpoint?.checkpoint.head_hash ?? null,
    file.checkpoint?.checkpoint.issued_at ?? null,
    file.checkpoint?.server_key_id ?? null,
    file.checkpoint?.signature ?? null,
  ];
  const lines = [[...EXPORT_COLUMNS, ...CSV_CHECKPOINT_COLUMNS].join(",")];
  for (const row of file.reports) {
    lines.push(
      [...EXPORT_COLUMNS.map((column) => row[column]), ...tail]
        .map(csvCell)
        .join(","),
    );
  }
  return `${lines.join("\r\n")}\r\n`;
}

export function toExportJson(file: ExportFile): string {
  return `${JSON.stringify(file, null, 2)}\n`;
}
