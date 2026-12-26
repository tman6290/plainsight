import {
  shortFingerprint,
  type IntegrityStatus,
  type SignedCheckpoint,
  type TamperFailure,
  type TamperReport,
} from "@plainsight/shared";
import { formatDateTime, formatDayTime, formatReceived } from "./format.js";
import { shortDeviceId } from "./invites.js";
import { messages } from "./messages.js";

const HEX_64 = /^[0-9a-f]{64}$/;
const ISO_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/;

/** What the last check says, in order of seriousness: chain, checkpoint, reports. */
export type Verdict =
  | { kind: "none" }
  | { kind: "ok"; entries: number; reports: number }
  | { kind: "chain"; seq: number | null; reason: string }
  | { kind: "checkpoint"; seq: number | null }
  | { kind: "reports"; count: number; chainOk: boolean };

export function verdictOf(status: IntegrityStatus | null): Verdict {
  const last = status?.last ?? null;
  if (last === null) return { kind: "none" };
  if (!last.chain.ok) {
    const reason = last.chain.reason;
    return {
      kind: "chain",
      seq: last.chain.broken_seq,
      reason:
        reason === null
          ? messages.chainReasonUnknown
          : messages.chainReasons[reason],
    };
  }
  if (!last.checkpoints.ok) {
    return { kind: "checkpoint", seq: last.checkpoints.bad_seq };
  }
  if (!last.reports.ok || !last.ok) {
    return {
      kind: "reports",
      count: Math.max(last.reports.failed, 1),
      chainOk: true,
    };
  }
  return {
    kind: "ok",
    entries: last.chain.entries,
    reports: last.reports.checked,
  };
}

export function headline(verdict: Verdict): string {
  switch (verdict.kind) {
    case "ok":
      return messages.bannerOk(verdict.entries, verdict.reports);
    case "chain":
      return messages.bannerChain(verdict.seq);
    case "checkpoint":
      return messages.bannerCheckpoint(verdict.seq);
    case "reports":
      return messages.bannerReports(verdict.count);
    case "none":
      return messages.noCheckYetTitle;
  }
}

export function bannerBody(verdict: Verdict): string {
  switch (verdict.kind) {
    case "ok":
      return messages.bannerOkBody;
    case "chain":
      return verdict.reason;
    case "checkpoint":
      return messages.bannerCheckpointBody;
    case "reports":
      return (
        messages.bannerReportsBody +
        (verdict.chainOk ? messages.bannerReportsChainOk : "")
      );
    case "none":
      return messages.noCheckYetBody;
  }
}

/** How many alerts the sidebar chip counts: one for each test that failed. */
export function alertCount(status: IntegrityStatus | null): number {
  const last = status?.last ?? null;
  if (last === null) return 0;
  let count = 0;
  if (!last.chain.ok) count += 1;
  if (!last.checkpoints.ok) count += 1;
  if (!last.reports.ok) count += 1;
  return count === 0 && !last.ok ? 1 : count;
}

/** The first finding of Test 2, or null when there is none to show. */
export function firstFinding(
  report: TamperReport | null,
): TamperFailure | null {
  return report?.reports.failures[0] ?? null;
}

export function eventLabel(eventType: string): string {
  return messages.eventLabels[eventType] ?? eventType;
}

/** "0194…7C2E". */
export function shortReportId(id: string): string {
  return shortDeviceId(id);
}

/** A hash shows as three groups of four; a time reads as a time; the rest stays as it is. */
export function displayValue(value: string | null): string {
  if (value === null || value === "") return messages.valueNone;
  if (HEX_64.test(value)) return shortFingerprint(value);
  if (ISO_TIME.test(value)) return formatDateTime(value);
  return value;
}

/** "today at 11:02", or "1 Dec, 11:02" on another day. */
export function whenLabel(iso: string, now: Date): string {
  const time = Date.parse(iso);
  if (Number.isNaN(time)) return iso;
  const sameDay = formatReceived(iso, now.toISOString());
  if (sameDay === formatReceived(iso, iso)) {
    return messages.todayAt(sameDay);
  }
  return formatDayTime(iso);
}

/** "seconds ago", "2 minutes ago", "3 hours ago", then a date. */
export function agoLabel(iso: string, now: Date): string {
  const then = Date.parse(iso);
  if (Number.isNaN(then)) return iso;
  const minutes = Math.floor((now.getTime() - then) / 60_000);
  if (minutes < 1) return messages.agoJustNow;
  if (minutes < 60) return messages.agoMinutes(minutes);
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return messages.agoHours(hours);
  return formatDayTime(iso);
}

/** The time of a log entry: the clock time today, the date and time before. */
export function entryTime(iso: string, now: Date): string {
  return formatReceived(iso, now.toISOString());
}

export function subline(status: IntegrityStatus, now: Date): string {
  const every = status.check_interval_minutes;
  const last = status.last;
  if (last === null) return messages.integrityNoCheckSub(every);
  return messages.integrityLastCheck(whenLabel(last.checked_at, now), every);
}

export function checkpointFileName(checkpoint: SignedCheckpoint): string {
  return `checkpoint-${checkpoint.checkpoint.seq}.json`;
}

/** The signed checkpoint exactly as the server issued it, indented for reading. */
export function checkpointJson(checkpoint: SignedCheckpoint): string {
  return `${JSON.stringify(checkpoint, null, 2)}\n`;
}

/** The state of the queue pill. */
export type PillState =
  | { kind: "hidden" }
  | { kind: "unchecked" }
  | { kind: "alert" }
  | { kind: "intact"; text: string };

export function pillState(
  status: IntegrityStatus | null,
  now: Date,
): PillState {
  if (status === null) return { kind: "hidden" };
  const last = status.last;
  if (last === null) return { kind: "unchecked" };
  if (alertCount(status) > 0) return { kind: "alert" };
  return {
    kind: "intact",
    text: messages.pillIntact(
      agoLabel(last.checked_at, now),
      last.chain.entries,
    ),
  };
}
