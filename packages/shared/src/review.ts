import { z } from "zod";
import { reportAiSchema } from "./ai.js";
import { isCategoryId, languageCodeSchema } from "./lists.js";
import { inputModeSchema, SHA256_HEX_PATTERN } from "./report.js";
import { signedCheckpointSchema } from "./trust.js";

// The coordinator's side of a report: review actions, the ranked queue, the
// rule that links reports, and the export (prompt 06). The AI suggests; each
// value in a review is a person's decision, stored apart from the suggestion.

// --- Review actions ---

export const REVIEW_ACTIONS = [
  "confirm",
  "correct",
  "merge",
  "reject",
] as const;
export const reviewActionSchema = z.enum(REVIEW_ACTIONS);
export type ReviewAction = z.infer<typeof reviewActionSchema>;

/**
 * Where a report stands. `received`: the AI job has not finished. `in_review`:
 * it waits for a coordinator. The other four name the latest review.
 */
export const REPORT_STATUSES = [
  "received",
  "in_review",
  "confirmed",
  "corrected",
  "merged",
  "rejected",
] as const;
export const reportStatusSchema = z.enum(REPORT_STATUSES);
export type ReportStatus = z.infer<typeof reportStatusSchema>;

export const STATUS_OF_ACTION: Record<ReviewAction, ReportStatus> = {
  confirm: "confirmed",
  correct: "corrected",
  merge: "merged",
  reject: "rejected",
};

/** The short list a rejection picks from. The observer sees the code's label and no free text. */
export const REJECT_REASONS = [
  { code: "duplicate", label: "The same report was sent twice" },
  { code: "not_an_incident", label: "Not about the election process" },
  { code: "unclear", label: "Too unclear to use" },
  { code: "test_report", label: "A test or practice report" },
  { code: "wrong_unit", label: "Filed under the wrong polling unit" },
  { code: "other", label: "Another reason" },
] as const;
export type RejectReasonCode = (typeof REJECT_REASONS)[number]["code"];
const REJECT_CODES = REJECT_REASONS.map((reason) => reason.code) as [
  RejectReasonCode,
  ...RejectReasonCode[],
];
export const rejectReasonSchema = z.enum(REJECT_CODES);

export const MAX_REASON_NOTE_CHARS = 500;
export const MAX_REVIEW_TEXT_CHARS = 8000;

const categoryId = z.string().refine(isCategoryId, "unknown category");
const severity = z.number().int().min(0).max(4);

/**
 * What the dashboard sends. `expected_latest_review_id` is the newest review
 * the coordinator saw (null for none): a second coordinator who decided in
 * the meantime gets a conflict, never a silent overwrite.
 */
export const reviewRequestSchema = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("confirm"),
    expected_latest_review_id: z.number().int().nullable(),
  }),
  z.strictObject({
    action: z.literal("correct"),
    category: categoryId,
    severity,
    /** The coordinator's English text, when the machine translation was wrong. */
    translation_text: z
      .string()
      .trim()
      .min(1)
      .max(MAX_REVIEW_TEXT_CHARS)
      .nullable()
      .default(null),
    expected_latest_review_id: z.number().int().nullable(),
  }),
  z.strictObject({
    action: z.literal("merge"),
    merged_into: z.uuid(),
    category: categoryId,
    severity,
    expected_latest_review_id: z.number().int().nullable(),
  }),
  z.strictObject({
    action: z.literal("reject"),
    reason_code: rejectReasonSchema,
    reason_note: z
      .string()
      .trim()
      .max(MAX_REASON_NOTE_CHARS)
      .nullable()
      .default(null),
    expected_latest_review_id: z.number().int().nullable(),
  }),
]);
export type ReviewRequest = z.input<typeof reviewRequestSchema>;
export type ParsedReviewRequest = z.output<typeof reviewRequestSchema>;

/** One row of the append-only reviews table, as the dashboard reads it. */
export const reviewSchema = z.object({
  review_id: z.number().int(),
  report_id: z.string(),
  action: reviewActionSchema,
  /** The coordinator's username. Dashboard only: no export carries it. */
  reviewed_by: z.string(),
  category: z.string().nullable(),
  severity: z.number().int().nullable(),
  /** What the AI suggested when the coordinator decided. */
  ai_category: z.string().nullable(),
  ai_severity: z.number().int().nullable(),
  translation_text: z.string().nullable(),
  merged_into: z.string().nullable(),
  reason_code: z.string().nullable(),
  reason_note: z.string().nullable(),
  /** The review this one replaces. History stays. */
  supersedes: z.number().int().nullable(),
  created_at: z.string(),
});
export type Review = z.infer<typeof reviewSchema>;

export const reviewAnswerSchema = z.object({ review: reviewSchema });

/** The fields of a stored review that its audit entry vouches for, by hash. */
export interface ReviewHashedRow {
  review_id: number;
  report_id: string;
  coordinator_id: number;
  action: string;
  category: string | null;
  severity: number | null;
  ai_category: string | null;
  ai_severity: number | null;
  translation_text: string | null;
  merged_into: string | null;
  reason_code: string | null;
  reason_note: string | null;
  supersedes: number | null;
  created_at: string;
}

// --- Corroboration by rule ---

export const DEFAULT_CORROBORATION_WINDOW_MINUTES = 60;

export interface Linkable {
  report_id: string;
  pu_id: string;
  captured_at: string;
  /** The coordinator's category once reviewed, the AI's before that. */
  category: string | null;
  rejected: boolean;
}

/**
 * The rule: two reports link when they share a polling unit and a category
 * and their capture times lie within the window, edges included. A report
 * with no category, or a rejected one, links to nothing. A link is a hint to
 * look. Agreement between reports proves nothing by itself.
 */
export function linkedReports<T extends Linkable>(
  reports: readonly T[],
  windowMinutes: number,
): Map<string, T[]> {
  const windowMs = windowMinutes * 60_000;
  const groups = new Map<string, { at: number; report: T }[]>();
  const links = new Map<string, T[]>();
  for (const report of reports) {
    links.set(report.report_id, []);
    if (report.category === null || report.rejected) continue;
    const key = `${report.pu_id}\n${report.category}`;
    const group = groups.get(key) ?? [];
    group.push({ at: Date.parse(report.captured_at), report });
    groups.set(key, group);
  }
  for (const group of groups.values()) {
    group.sort((a, b) => a.at - b.at);
    for (let i = 0; i < group.length; i += 1) {
      const left = group[i];
      if (!left) continue;
      for (let j = i + 1; j < group.length; j += 1) {
        const right = group[j];
        if (!right || right.at - left.at > windowMs) break;
        links.get(left.report.report_id)?.push(right.report);
        links.get(right.report.report_id)?.push(left.report);
      }
    }
  }
  return links;
}

// --- Ranking ---

/** Under this confidence a suggestion counts as shaky and moves up its severity band. */
export const LOW_CONFIDENCE_BELOW = 0.75;

export interface Rankable {
  /** False once a coordinator has decided. */
  waiting: boolean;
  /** The AI's suggested severity. Null when it abstained, failed or has not run. */
  severity: number | null;
  confidence: number | null;
  linked: number;
  received_at: string;
}

export interface Rank {
  /** Sort by these, in order, larger first, except `age` where older wins. */
  key: [number, number, number, number, number];
  /** Why the report sits where it does, in words: "Severity 4, 2 linked reports". */
  reason: string;
}

/**
 * The one ranking rule of the review queue. docs/MODEL_CARD.md describes it.
 *
 * 1. Reports nobody has reviewed come first.
 * 2. Suggested severity, highest first. A report with no suggestion (the AI
 *    abstained, failed or has not run) sits just under severity 4: nobody
 *    knows yet how serious it is, so a person should look soon.
 * 3. Inside one severity, a low-confidence suggestion comes first.
 * 4. Then the number of linked reports, most first.
 * 5. Then age: the report that has waited longest comes first.
 *
 * The rule orders work for a person. It decides nothing about a report.
 */
export function rankOf(report: Rankable): Rank {
  const noSuggestion = report.severity === null;
  const band = noSuggestion ? 3.5 : (report.severity ?? 0);
  const lowConfidence =
    !noSuggestion &&
    report.confidence !== null &&
    report.confidence < LOW_CONFIDENCE_BELOW;
  const parts: string[] = [];
  if (noSuggestion) parts.push("No severity yet: a person should look soon");
  else parts.push(`Severity ${String(report.severity)}`);
  if (lowConfidence) parts.push("low confidence");
  if (report.linked > 0)
    parts.push(
      `${String(report.linked)} linked ${report.linked === 1 ? "report" : "reports"}`,
    );
  return {
    key: [
      report.waiting ? 1 : 0,
      band,
      lowConfidence ? 1 : 0,
      report.linked,
      -Date.parse(report.received_at),
    ],
    reason: parts.join(", "),
  };
}

export function compareRank(a: Rank, b: Rank): number {
  for (let i = 0; i < a.key.length; i += 1) {
    const diff = (b.key[i] ?? 0) - (a.key[i] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

// --- The queue and the review desk ---

export const QUEUE_VIEWS = ["waiting", "manual", "reviewed", "all"] as const;

export const queueQuerySchema = z.strictObject({
  page: z.coerce.number().int().min(1).max(100000).default(1),
  page_size: z.coerce.number().int().min(1).max(100).default(50),
  /** waiting: not reviewed. manual: not reviewed and no AI suggestion. */
  view: z.enum(QUEUE_VIEWS).default("waiting"),
  state: z.string().min(1).max(80).optional(),
  lga: z.string().min(1).max(80).optional(),
  category: z.string().min(1).max(80).optional(),
  status: reportStatusSchema.optional(),
  language: languageCodeSchema.optional(),
});
export type QueueQuery = z.infer<typeof queueQuerySchema>;

export const queueItemSchema = z.object({
  report_id: z.string(),
  pu_id: z.string(),
  state: z.string(),
  lga: z.string(),
  ward: z.string(),
  captured_at: z.string(),
  received_at: z.string(),
  input_mode: inputModeSchema,
  language_hint: languageCodeSchema.nullable(),
  /** The observer's choice, or what the speech model heard. */
  language: languageCodeSchema.nullable(),
  text: z.string().nullable(),
  has_audio: z.boolean(),
  /** True once the audio went after review. Its hash stays. */
  audio_deleted: z.boolean(),
  audio_mime: z.string().nullable(),
  status: reportStatusSchema,
  /** Null for a report with no AI job. */
  ai: reportAiSchema.nullable(),
  /** The newest review, or null. */
  review: reviewSchema.nullable(),
  /** The coordinator's category and severity once reviewed, the AI's before. */
  category: z.string().nullable(),
  severity: z.number().int().nullable(),
  linked_count: z.number().int(),
  rank_reason: z.string(),
});
export type QueueItem = z.infer<typeof queueItemSchema>;

export const queueSchema = z.object({
  reports: z.array(queueItemSchema),
  page: z.number().int(),
  page_size: z.number().int(),
  /** Reports that match the view and the filters. */
  total: z.number().int(),
  counts: z.object({
    waiting: z.number().int(),
    manual: z.number().int(),
    reviewed: z.number().int(),
  }),
  /** Values present in the data, for the filter menus. */
  filters: z.object({
    states: z.array(z.string()),
    lgas: z.array(z.object({ state: z.string(), lga: z.string() })),
  }),
  window_minutes: z.number(),
});
export type Queue = z.infer<typeof queueSchema>;

/** Another report beside the one on the desk: a link by rule, or a merge candidate. */
export const relatedReportSchema = z.object({
  report_id: z.string(),
  captured_at: z.string(),
  category: z.string().nullable(),
  status: reportStatusSchema,
  /** English text, cut short. */
  snippet: z.string(),
  /** True when the rule links it; false for a mere neighbour at the same unit. */
  linked: z.boolean(),
});
export type RelatedReport = z.infer<typeof relatedReportSchema>;

export const reportDetailSchema = z.object({
  report: queueItemSchema,
  /** Newest first. */
  reviews: z.array(reviewSchema),
  /** Linked by rule, then other reports from the same unit: the merge picker's list. */
  related: z.array(relatedReportSchema),
  /** Position of the report's `report.received` entry in the log. */
  audit_seq: z.number().int().nullable(),
  payload_sha256: z.string(),
  retention_hours: z.number(),
  window_minutes: z.number(),
  queue: z.object({
    /** 1-based place among waiting reports, or null once reviewed. */
    position: z.number().int().nullable(),
    waiting: z.number().int(),
    next_report_id: z.string().nullable(),
  }),
});
export type ReportDetail = z.infer<typeof reportDetailSchema>;

// --- Status for the observer (S3.9, S3.10) ---

/**
 * Signed request, v1. The phone signs the canonical JSON of this object with
 * the device key, by the rule it signs a report with, and sends the fields in
 * headers. `purpose` keeps a request signature apart from a report signature.
 */
export const signedRequestV1Schema = z.strictObject({
  v: z.literal(1),
  purpose: z.literal("request"),
  method: z.literal("GET"),
  path: z.string().min(1).max(200),
  device_id: z.string().regex(SHA256_HEX_PATTERN),
  /** ISO 8601 UTC. The server accepts five minutes either side of its clock. */
  timestamp: z.iso.datetime(),
  /** 16 random bytes, base64url. Single use. */
  nonce: z.string().regex(/^[A-Za-z0-9_-]{22}$/),
});
export type SignedRequestV1 = z.infer<typeof signedRequestV1Schema>;

export const REQUEST_MAX_SKEW_MS = 5 * 60_000;
export const SIGNED_REQUEST_HEADERS = {
  device: "X-PS-Device",
  timestamp: "X-PS-Timestamp",
  nonce: "X-PS-Nonce",
  signature: "X-PS-Signature",
} as const;

export function signedRequestBody(
  path: string,
  deviceId: string,
  timestamp: string,
  nonce: string,
): SignedRequestV1 {
  return {
    v: 1,
    purpose: "request",
    method: "GET",
    path,
    device_id: deviceId,
    timestamp,
    nonce,
  };
}

export const REPORT_STATUS_PATH = "/v1/reports/status";

/** What a phone learns about its own reports: ids, a status and a reason code. No text. */
export const deviceReportStatusSchema = z.strictObject({
  report_id: z.string(),
  status: reportStatusSchema,
  /** Set for a rejected report: a code from REJECT_REASONS. */
  reason_code: rejectReasonSchema.nullable(),
});
export type DeviceReportStatus = z.infer<typeof deviceReportStatusSchema>;

export const deviceStatusListSchema = z.strictObject({
  reports: z.array(deviceReportStatusSchema),
});
export type DeviceStatusList = z.infer<typeof deviceStatusListSchema>;

// --- Export (S5.5) ---

export const exportRequestSchema = z.strictObject({
  format: z.enum(["csv", "json"]),
  /** False needs the admin role. */
  masked: z.boolean().default(true),
});
export type ExportRequest = z.input<typeof exportRequestSchema>;

/**
 * The fields of an exported report, and no other. No device id, no reviewer,
 * no audio, no original-language text.
 */
export const exportRowSchema = z.strictObject({
  report_id: z.string(),
  pu_id: z.string(),
  state: z.string(),
  lga: z.string(),
  captured_at: z.string(),
  received_at: z.string(),
  language: z.string().nullable(),
  /** English text, with personal names masked unless the export says otherwise. */
  text_en: z.string().nullable(),
  category: z.string().nullable(),
  severity: z.number().int().nullable(),
  review_status: z.enum(["confirmed", "corrected", "merged", "rejected"]),
  corroboration_count: z.number().int(),
  payload_sha256: z.string(),
  /** Position of the report's entry in the audit log. */
  audit_seq: z.number().int().nullable(),
});
export type ExportRow = z.infer<typeof exportRowSchema>;

export const exportFileSchema = z.strictObject({
  exported_at: z.string(),
  names_masked: z.boolean(),
  note: z.string(),
  /** The newest signed checkpoint, so a reader can check each hash against the log. */
  checkpoint: signedCheckpointSchema.nullable(),
  reports: z.array(exportRowSchema),
});
export type ExportFile = z.infer<typeof exportFileSchema>;
