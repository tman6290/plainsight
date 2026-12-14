import type { Pool } from "pg";
import {
  compareRank,
  linkedReports,
  rankOf,
  reportAiSchema,
  STATUS_OF_ACTION,
  type DeviceReportStatus,
  type ExportRow,
  type LanguageCode,
  type Queue,
  type QueueItem,
  type QueueQuery,
  type Rank,
  type RejectReasonCode,
  type RelatedReport,
  type ReportDetail,
  type ReportStatus,
  type Review,
} from "@plainsight/shared";
import { REVIEW_COLUMNS, toReview, type ReviewRow } from "./reviews.js";

// The review desk's read side: the ranked queue, one report in full, the
// rows of an export and the status a phone may read. Ranking and linking are
// the two pure functions in packages/shared (rankOf, linkedReports); this
// file feeds them. The desk loads the newest reports into memory and sorts
// them there, which suits a prototype and one observer group on election day.

/** The most reports the desk ranks at once. Older ones stay stored. */
export const DESK_LIMIT = 5000;
const SNIPPET_CHARS = 160;
const RELATED_LIMIT = 20;

interface DeskRow {
  report_id: string;
  pu_id: string;
  state: string;
  lga: string;
  ward: string;
  captured_at: Date;
  received_at: Date;
  input_mode: QueueItem["input_mode"];
  language_hint: LanguageCode | null;
  text: string | null;
  audio_sha256: string | null;
  audio_path: string | null;
  audio_mime: string | null;
  payload_sha256: string;
  audit_seq: string | null;
  ai: unknown;
  review: ReviewRow | null;
  reviewer: string | null;
}

export interface DeskEntry {
  item: QueueItem;
  rank: Rank;
  /** The best English text there is: the coordinator's, the machine's, or the original. */
  english: string | null;
  linked: DeskEntry[];
  payload_sha256: string;
  audit_seq: number | null;
}

const LIST_SQL = `
  SELECT r.report_id, r.pu_id, p.state, p.lga, p.ward, r.captured_at, r.received_at,
         r.input_mode, r.language_hint, r.text, r.audio_sha256, r.audio_path, r.audio_mime,
         r.payload_sha256, c.audit_seq,
         CASE WHEN j.job_id IS NULL THEN NULL ELSE jsonb_build_object(
           'state', j.state,
           'transcript', CASE WHEN a.transcript_text IS NULL THEN NULL ELSE jsonb_build_object(
             'text', a.transcript_text, 'language', a.transcript_language,
             'model_id', a.transcript_model_id, 'model_version', a.transcript_model_version) END,
           'translation_en', CASE WHEN a.translation_text IS NULL THEN NULL ELSE jsonb_build_object(
             'text', a.translation_text,
             'model_id', a.translation_model_id, 'model_version', a.translation_model_version) END,
           'triage', CASE WHEN a.report_id IS NULL THEN NULL ELSE jsonb_build_object(
             'category', a.category, 'severity', a.severity, 'confidence', a.confidence,
             'reason', a.reason, 'abstained', a.abstained,
             'model_id', a.triage_model_id, 'model_version', a.triage_model_version) END
         ) END AS ai,
         v.review, v.reviewer
    FROM reports r
    JOIN polling_units p ON p.pu_id = r.pu_id
    LEFT JOIN jobs j ON j.report_id = r.report_id
    LEFT JOIN ai_outputs a ON a.report_id = r.report_id
    LEFT JOIN receipts c ON c.report_id = r.report_id
    LEFT JOIN LATERAL (
      SELECT to_jsonb(x) AS review, u.username AS reviewer
        FROM (SELECT ${REVIEW_COLUMNS} FROM reviews w
               WHERE w.report_id = r.report_id ORDER BY w.review_id DESC LIMIT 1) x
        JOIN coordinators u ON u.coordinator_id = x.coordinator_id
    ) v ON true`;

/** A review read through to_jsonb: ids and the time arrive as JSON values. */
function reviewFromJson(json: ReviewRow): ReviewRow {
  return {
    ...json,
    review_id: String(json.review_id),
    coordinator_id: String(json.coordinator_id),
    supersedes: json.supersedes === null ? null : String(json.supersedes),
    created_at: new Date(json.created_at),
  };
}

function snippetOf(text: string | null): string {
  if (text === null) return "";
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length <= SNIPPET_CHARS
    ? flat
    : `${flat.slice(0, SNIPPET_CHARS - 1)}…`;
}

export async function loadDesk(
  pool: Pool,
  windowMinutes: number,
): Promise<DeskEntry[]> {
  const rows = await pool.query<DeskRow>(
    `${LIST_SQL} ORDER BY r.received_at DESC, r.report_id DESC LIMIT $1`,
    [DESK_LIMIT],
  );
  const entries = rows.rows.map((row): DeskEntry => {
    // The schema the dashboard parses with: a bad row fails here, loudly.
    const ai = reportAiSchema.nullable().parse(row.ai);
    const review: Review | null =
      row.review === null
        ? null
        : toReview(reviewFromJson(row.review), row.reviewer ?? "");
    const pending = ai?.state === "queued" || ai?.state === "running";
    const status: ReportStatus = review
      ? STATUS_OF_ACTION[review.action]
      : pending
        ? "received"
        : "in_review";
    const decided = review !== null && review.action !== "reject";
    const item: QueueItem = {
      report_id: row.report_id,
      pu_id: row.pu_id,
      state: row.state,
      lga: row.lga,
      ward: row.ward,
      captured_at: row.captured_at.toISOString(),
      received_at: row.received_at.toISOString(),
      input_mode: row.input_mode,
      language_hint: row.language_hint,
      language: row.language_hint ?? ai?.transcript?.language ?? null,
      text: row.text,
      has_audio: row.audio_path !== null,
      audio_deleted: row.audio_sha256 !== null && row.audio_path === null,
      audio_mime: row.audio_mime,
      status,
      ai,
      review,
      category: decided ? review.category : (ai?.triage?.category ?? null),
      severity: decided ? review.severity : (ai?.triage?.severity ?? null),
      linked_count: 0,
      rank_reason: "",
    };
    return {
      item,
      rank: { key: [0, 0, 0, 0, 0], reason: "" },
      english:
        review?.translation_text ??
        ai?.translation_en?.text ??
        ai?.transcript?.text ??
        row.text,
      linked: [],
      payload_sha256: row.payload_sha256,
      audit_seq: row.audit_seq === null ? null : Number(row.audit_seq),
    };
  });

  const byId = new Map(entries.map((entry) => [entry.item.report_id, entry]));
  const links = linkedReports(
    entries.map((entry) => ({
      report_id: entry.item.report_id,
      pu_id: entry.item.pu_id,
      captured_at: entry.item.captured_at,
      category: entry.item.category,
      rejected: entry.item.status === "rejected",
    })),
    windowMinutes,
  );
  for (const entry of entries) {
    const linked = links.get(entry.item.report_id) ?? [];
    entry.linked = linked.flatMap((other) => byId.get(other.report_id) ?? []);
    entry.item.linked_count = entry.linked.length;
    entry.rank = rankOf({
      waiting: entry.item.review === null,
      severity: entry.item.ai?.triage?.severity ?? null,
      confidence: entry.item.ai?.triage?.confidence ?? null,
      linked: entry.linked.length,
      received_at: entry.item.received_at,
    });
    entry.item.rank_reason = entry.rank.reason;
  }
  entries.sort((a, b) => compareRank(a.rank, b.rank));
  return entries;
}

const isWaiting = (entry: DeskEntry): boolean => entry.item.review === null;
/** Waiting, with no suggestion to confirm: the AI abstained, failed or never ran. */
const isManual = (entry: DeskEntry): boolean =>
  entry.item.status === "in_review" &&
  (entry.item.ai?.triage?.category ?? null) === null;

export function queueOf(
  desk: readonly DeskEntry[],
  query: QueueQuery,
  windowMinutes: number,
): Queue {
  let rows = desk.filter((entry) => {
    if (query.view === "waiting") return isWaiting(entry);
    if (query.view === "manual") return isManual(entry);
    if (query.view === "reviewed") return !isWaiting(entry);
    return true;
  });
  rows = rows.filter(
    ({ item }) =>
      (query.state === undefined || item.state === query.state) &&
      (query.lga === undefined || item.lga === query.lga) &&
      (query.category === undefined || item.category === query.category) &&
      (query.status === undefined || item.status === query.status) &&
      (query.language === undefined || item.language === query.language),
  );
  if (query.view === "reviewed") {
    // Newest decision first.
    rows = [...rows].sort(
      (a, b) =>
        (b.item.review?.review_id ?? 0) - (a.item.review?.review_id ?? 0),
    );
  }
  const offset = (query.page - 1) * query.page_size;
  const places = new Map<string, { state: string; lga: string }>();
  for (const { item } of desk)
    places.set(`${item.state}\n${item.lga}`, {
      state: item.state,
      lga: item.lga,
    });
  return {
    reports: rows.slice(offset, offset + query.page_size).map((e) => e.item),
    page: query.page,
    page_size: query.page_size,
    total: rows.length,
    counts: {
      waiting: desk.filter(isWaiting).length,
      manual: desk.filter(isManual).length,
      reviewed: desk.filter((entry) => !isWaiting(entry)).length,
    },
    filters: {
      states: [...new Set(desk.map((entry) => entry.item.state))].sort(),
      lgas: [...places.values()].sort(
        (a, b) => a.state.localeCompare(b.state) || a.lga.localeCompare(b.lga),
      ),
    },
    window_minutes: windowMinutes,
  };
}

function related(entry: DeskEntry, linked: boolean): RelatedReport {
  return {
    report_id: entry.item.report_id,
    captured_at: entry.item.captured_at,
    category: entry.item.category,
    status: entry.item.status,
    snippet: snippetOf(entry.english),
    linked,
  };
}

const HISTORY_COLUMNS = REVIEW_COLUMNS.split(",")
  .map((column) => `w.${column.trim()}`)
  .join(", ");

export async function detailOf(
  pool: Pool,
  desk: readonly DeskEntry[],
  reportId: string,
  config: { retentionHours: number; windowMinutes: number },
): Promise<ReportDetail | null> {
  const entry = desk.find((item) => item.item.report_id === reportId);
  if (!entry) return null;
  const history = await pool.query<ReviewRow & { username: string }>(
    `SELECT ${HISTORY_COLUMNS}, u.username
       FROM reviews w JOIN coordinators u ON u.coordinator_id = w.coordinator_id
      WHERE w.report_id = $1 ORDER BY w.review_id DESC`,
    [reportId],
  );
  const linkedIds = new Set(entry.linked.map((other) => other.item.report_id));
  const neighbours = desk
    .filter(
      (other) =>
        other.item.pu_id === entry.item.pu_id &&
        other.item.report_id !== reportId &&
        !linkedIds.has(other.item.report_id),
    )
    .sort((a, b) => b.item.captured_at.localeCompare(a.item.captured_at));
  const waiting = desk.filter(isWaiting);
  const at = waiting.indexOf(entry);
  const next =
    at >= 0
      ? (waiting[at + 1] ?? (at > 0 ? waiting[0] : undefined))
      : waiting[0];
  return {
    report: entry.item,
    reviews: history.rows.map((row) => toReview(row, row.username)),
    related: [
      ...[...entry.linked]
        .sort((a, b) => b.item.captured_at.localeCompare(a.item.captured_at))
        .map((other) => related(other, true)),
      ...neighbours.map((other) => related(other, false)),
    ].slice(0, RELATED_LIMIT),
    audit_seq: entry.audit_seq,
    payload_sha256: entry.payload_sha256,
    retention_hours: config.retentionHours,
    window_minutes: config.windowMinutes,
    queue: {
      position: at >= 0 ? at + 1 : null,
      waiting: waiting.length,
      next_report_id: next?.item.report_id ?? null,
    },
  };
}

/** Reviewed reports, oldest first, as export rows. `mask` runs on the English text. */
export function exportRowsOf(
  desk: readonly DeskEntry[],
  mask: (text: string) => string,
): ExportRow[] {
  return desk
    .filter((entry) => entry.item.review !== null)
    .sort((a, b) => a.item.received_at.localeCompare(b.item.received_at))
    .map((entry): ExportRow => {
      const status = entry.item.status;
      if (status === "received" || status === "in_review")
        throw new Error("a reviewed report has no review status");
      return {
        report_id: entry.item.report_id,
        pu_id: entry.item.pu_id,
        state: entry.item.state,
        lga: entry.item.lga,
        captured_at: entry.item.captured_at,
        received_at: entry.item.received_at,
        language: entry.item.language,
        text_en: entry.english === null ? null : mask(entry.english),
        category: entry.item.category,
        severity: entry.item.severity,
        review_status: status,
        corroboration_count: entry.item.linked_count,
        payload_sha256: entry.payload_sha256,
        audit_seq: entry.audit_seq,
      };
    });
}

/** What one device may read about its own reports (S3.9, S3.10): no text at all. */
export async function deviceStatuses(
  pool: Pool,
  deviceId: string,
): Promise<DeviceReportStatus[]> {
  const rows = await pool.query<{
    report_id: string;
    job_state: string | null;
    action: keyof typeof STATUS_OF_ACTION | null;
    reason_code: RejectReasonCode | null;
  }>(
    `SELECT r.report_id, j.state AS job_state, v.action, v.reason_code
       FROM reports r
       LEFT JOIN jobs j ON j.report_id = r.report_id
       LEFT JOIN LATERAL (
         SELECT action, reason_code FROM reviews w
          WHERE w.report_id = r.report_id ORDER BY w.review_id DESC LIMIT 1
       ) v ON true
      WHERE r.device_id = $1
      ORDER BY r.received_at DESC LIMIT 500`,
    [deviceId],
  );
  return rows.rows.map((row) => ({
    report_id: row.report_id,
    status: row.action
      ? STATUS_OF_ACTION[row.action]
      : row.job_state === "queued" || row.job_state === "running"
        ? "received"
        : "in_review",
    reason_code: row.action === "reject" ? row.reason_code : null,
  }));
}
