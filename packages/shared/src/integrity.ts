import { z } from "zod";
import { auditEntrySchema, signedCheckpointSchema } from "./trust.js";

// The tamper check's result, as the API serves it to the dashboard and as the
// command-line check prints it (docs/ARCHITECTURE.md, section 3.2). A result
// carries ids, hashes and field names. It never carries report text.

export const TAMPER_TESTS = [
  // Test 2, a stored report against what its observer signed.
  "no_log_entry", // the report has no report.received entry
  "payload_changed", // the stored payload no longer has the logged hash
  "stored_hash_changed", // the payload_sha256 column differs from the logged hash
  "signature_changed", // the stored signature differs from the logged one
  "signature_invalid", // the device key does not verify the stored payload
  "device_key_changed", // the stored device key no longer hashes to the device id
  "device_not_in_log", // the device has no device.enrolled entry
  "payload_unreadable", // the stored payload is not a valid payload v1
  "column_changed", // a column that mirrors a payload field differs from it
  "received_at_changed", // the received time differs from the logged one
  // The log against the tables.
  "report_missing", // a report.received entry whose report row is gone
  "ai_output_changed", // a stored AI output no longer has the logged hash
  "ai_output_no_log_entry",
  "ai_output_missing", // an ai.output_attached entry whose row is gone
  // A coordinator's reviews against their entries.
  "review_changed", // a stored review no longer has the logged hash
  "review_no_log_entry",
  "review_missing", // a review entry whose row is gone
] as const;
export type TamperTest = (typeof TAMPER_TESTS)[number];

export const tamperFailureSchema = z.object({
  kind: z.enum(["report", "ai_output", "review", "log_entry"]),
  report_id: z.string().nullable(),
  /** The log entry that holds the original, when one exists. */
  audit_seq: z.number().int().nullable(),
  test: z.enum(TAMPER_TESTS),
  /** For `column_changed`: the column. */
  field: z.string().nullable(),
  /**
   * What the observer signed, or the log recorded, and what the database
   * holds now. A polling unit, a time or a hash. For the text column both
   * values are fingerprints: report text never enters a check result.
   */
  signed: z.string().nullable(),
  stored: z.string().nullable(),
});
export type TamperFailure = z.infer<typeof tamperFailureSchema>;

export const MAX_TAMPER_FAILURES_LISTED = 50;

export const tamperReportSchema = z.object({
  ok: z.boolean(),
  checked_at: z.string(),
  duration_ms: z.number().int(),
  /** Test 1: the chain, recomputed from the first entry. */
  chain: z.object({
    ok: z.boolean(),
    entries: z.number().int(),
    /** The first entry that fails. */
    broken_seq: z.number().int().nullable(),
    reason: z
      .enum(["seq_gap", "prev_hash_mismatch", "entry_hash_mismatch"])
      .nullable(),
  }),
  /** Each stored checkpoint against the log and the server key. */
  checkpoints: z.object({
    ok: z.boolean(),
    checked: z.number().int(),
    bad_seq: z.number().int().nullable(),
  }),
  /** Test 2: each stored report against what its observer signed. */
  reports: z.object({
    ok: z.boolean(),
    checked: z.number().int(),
    /** Reports with one finding or more. */
    failed: z.number().int(),
    /** The first findings, capped. */
    failures: z.array(tamperFailureSchema),
  }),
});
export type TamperReport = z.infer<typeof tamperReportSchema>;

export const integrityStatusSchema = z.object({
  /** Null until the first check has run. */
  last: tamperReportSchema.nullable(),
  check_interval_minutes: z.number(),
  checkpoint_interval_minutes: z.number(),
  checkpoint: signedCheckpointSchema.nullable(),
  checkpoint_count: z.number().int(),
  /** Newest first. */
  recent_entries: z.array(auditEntrySchema),
});
export type IntegrityStatus = z.infer<typeof integrityStatusSchema>;

export const tamperCheckAnswerSchema = z.object({ check: tamperReportSchema });
