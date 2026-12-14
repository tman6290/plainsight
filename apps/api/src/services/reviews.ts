import type { Pool, PoolClient } from "pg";
import {
  canonicalSha256Hex,
  type AuditEventType,
  type ParsedReviewRequest,
  type Review,
  type ReviewAction,
  type ReviewHashedRow,
} from "@plainsight/shared";
import { HttpError } from "../http/errors.js";
import {
  appendAudit,
  inTransaction,
  lockAuditHead,
  type AuditEvent,
} from "./audit.js";

// Coordinator reviews (docs/ARCHITECTURE.md section 5). Each action writes
// one row to the append-only reviews table and one audit entry, in one
// transaction (S4.4). Nothing here changes a report row, and nothing here
// runs without a coordinator's request: the software decides nothing.

export const REVIEW_COLUMNS = `review_id, report_id, coordinator_id, action, category, severity,
  ai_category, ai_severity, translation_text, merged_into, reason_code, reason_note,
  supersedes, created_at`;

export interface ReviewRow {
  review_id: string;
  report_id: string;
  coordinator_id: string;
  action: ReviewAction;
  category: string | null;
  severity: number | null;
  ai_category: string | null;
  ai_severity: number | null;
  translation_text: string | null;
  merged_into: string | null;
  reason_code: string | null;
  reason_note: string | null;
  supersedes: string | null;
  created_at: Date;
}

export function hashedReview(row: ReviewRow): ReviewHashedRow {
  return {
    review_id: Number(row.review_id),
    report_id: row.report_id,
    coordinator_id: Number(row.coordinator_id),
    action: row.action,
    category: row.category,
    severity: row.severity,
    ai_category: row.ai_category,
    ai_severity: row.ai_severity,
    translation_text: row.translation_text,
    merged_into: row.merged_into,
    reason_code: row.reason_code,
    reason_note: row.reason_note,
    supersedes: row.supersedes === null ? null : Number(row.supersedes),
    created_at: row.created_at.toISOString(),
  };
}

/**
 * SHA-256 over the canonical JSON of a stored review, read back from the
 * database. The audit entry holds this hash, so the public log vouches for a
 * decision without showing its category, its reason or its text.
 */
export function reviewSha256(row: ReviewRow): Promise<string> {
  return canonicalSha256Hex(hashedReview(row));
}

export const toReview = (row: ReviewRow, username: string): Review => ({
  review_id: Number(row.review_id),
  report_id: row.report_id,
  action: row.action,
  reviewed_by: username,
  category: row.category,
  severity: row.severity,
  ai_category: row.ai_category,
  ai_severity: row.ai_severity,
  translation_text: row.translation_text,
  merged_into: row.merged_into,
  reason_code: row.reason_code,
  reason_note: row.reason_note,
  supersedes: row.supersedes === null ? null : Number(row.supersedes),
  created_at: row.created_at.toISOString(),
});

const EVENT_OF_ACTION: Record<ReviewAction, AuditEventType> = {
  confirm: "review.confirmed",
  correct: "review.corrected",
  merge: "review.merged",
  reject: "review.rejected",
};

/** `reviewedBy` is the coordinator's row id, never a username. */
export function reviewEvent(row: ReviewRow, sha256: string): AuditEvent {
  return {
    eventType: EVENT_OF_ACTION[row.action],
    subjectId: row.report_id,
    payload: {
      review_id: Number(row.review_id),
      reviewed_by: Number(row.coordinator_id),
      review_sha256: sha256,
      reviewed_at: row.created_at.toISOString(),
    },
  };
}

type ParsedRequest = ParsedReviewRequest;

interface Decision {
  category: string | null;
  severity: number | null;
  translation_text: string | null;
  merged_into: string | null;
  reason_code: string | null;
  reason_note: string | null;
}

export interface Reviewer {
  coordinatorId: string;
  username: string;
}

/** Writes one review and its audit entry. Throws 404, 400 or 409 to refuse. */
export async function recordReview(
  pool: Pool,
  reportId: string,
  request: ParsedRequest,
  reviewer: Reviewer,
  now: () => Date = () => new Date(),
): Promise<Review> {
  return inTransaction(pool, async (client) => {
    // The head lock also puts reviews in one line: two coordinators who
    // decide at once are handled one after the other.
    await lockAuditHead(client);
    const row = await insertReview(client, reportId, request, reviewer, now);
    await appendAudit(client, reviewEvent(row, await reviewSha256(row)), now);
    return toReview(row, reviewer.username);
  });
}

async function insertReview(
  client: PoolClient,
  reportId: string,
  request: ParsedRequest,
  reviewer: Reviewer,
  now: () => Date,
): Promise<ReviewRow> {
  const found = await client.query<{
    ai_category: string | null;
    ai_severity: number | null;
    ai_translation: string | null;
    latest: string | null;
  }>(
    `SELECT a.category AS ai_category, a.severity AS ai_severity,
            a.translation_text AS ai_translation,
            (SELECT max(review_id) FROM reviews v WHERE v.report_id = r.report_id) AS latest
       FROM reports r LEFT JOIN ai_outputs a ON a.report_id = r.report_id
      WHERE r.report_id = $1`,
    [reportId],
  );
  const report = found.rows[0];
  if (!report) throw new HttpError(404, "not_found", "No such report.");

  const latest = report.latest === null ? null : Number(report.latest);
  if (latest !== request.expected_latest_review_id) {
    throw new HttpError(
      409,
      "review_conflict",
      "Someone else reviewed this report in the meantime. Reload it and decide again.",
    );
  }

  const decision: Decision = {
    category: null,
    severity: null,
    translation_text: null,
    merged_into: null,
    reason_code: null,
    reason_note: null,
  };
  if (request.action === "confirm") {
    if (report.ai_category === null || report.ai_severity === null) {
      throw new HttpError(
        409,
        "no_suggestion",
        "There is no AI suggestion to confirm. Choose a category and a severity.",
      );
    }
    decision.category = report.ai_category;
    decision.severity = report.ai_severity;
  } else if (request.action === "correct") {
    const sameLabels =
      request.category === report.ai_category &&
      request.severity === report.ai_severity;
    const sameText =
      request.translation_text === null ||
      request.translation_text === report.ai_translation;
    if (sameLabels && sameText) {
      throw new HttpError(
        400,
        "nothing_corrected",
        "Nothing differs from the AI suggestion. Use Confirm.",
      );
    }
    decision.category = request.category;
    decision.severity = request.severity;
    decision.translation_text = sameText ? null : request.translation_text;
  } else if (request.action === "merge") {
    if (request.merged_into === reportId) {
      throw new HttpError(
        400,
        "invalid_request",
        "A report cannot be merged with itself.",
      );
    }
    const target = await client.query(
      "SELECT 1 FROM reports WHERE report_id = $1",
      [request.merged_into],
    );
    if (target.rowCount === 0) {
      throw new HttpError(
        400,
        "unknown_report",
        "The report to merge with does not exist.",
      );
    }
    decision.category = request.category;
    decision.severity = request.severity;
    decision.merged_into = request.merged_into;
  } else {
    const note =
      request.reason_note === null || request.reason_note === ""
        ? null
        : request.reason_note;
    if (request.reason_code === "other" && note === null) {
      throw new HttpError(
        400,
        "reason_needed",
        "Say in a few words why the report is not accepted.",
      );
    }
    decision.reason_code = request.reason_code;
    decision.reason_note = note;
  }

  const inserted = await client.query<ReviewRow>(
    `INSERT INTO reviews
       (report_id, coordinator_id, action, category, severity, ai_category, ai_severity,
        translation_text, merged_into, reason_code, reason_note, supersedes, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
     RETURNING ${REVIEW_COLUMNS}`,
    [
      reportId,
      reviewer.coordinatorId,
      request.action,
      decision.category,
      decision.severity,
      report.ai_category,
      report.ai_severity,
      decision.translation_text,
      decision.merged_into,
      decision.reason_code,
      decision.reason_note,
      latest,
      now().toISOString(),
    ],
  );
  const row = inserted.rows[0];
  if (!row) throw new Error("review insert returned no row");
  return row;
}
