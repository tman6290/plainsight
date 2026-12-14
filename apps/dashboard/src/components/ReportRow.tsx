import { memo, type MouseEvent } from "react";
import {
  languageByCode,
  SEVERITY_SCALE,
  type QueueItem,
} from "@plainsight/shared";
import { aiView, categoryLabel, originalText } from "../ai.js";
import { formatDateTime, formatReceived } from "../format.js";
import { messages } from "../messages.js";
import { StatusChip } from "./StatusChip.js";

export function reviewPath(reportId: string): string {
  return `/review/${reportId}`;
}

function metaLine(report: QueueItem): string {
  const language = report.language
    ? languageByCode(report.language).label
    : messages.languageNotSet;
  return [
    report.pu_id,
    report.state,
    language,
    report.input_mode === "voice" ? messages.voice : messages.typed,
    messages.captured(formatDateTime(report.captured_at)),
    messages.received(formatReceived(report.received_at, report.captured_at)),
  ].join(" · ");
}

/** The English text when there is one, so a coordinator can scan the queue; the original otherwise. */
function rowText(report: QueueItem): {
  text: string;
  muted: boolean;
  lang: string | undefined;
} {
  const english =
    report.review?.translation_text ?? report.ai?.translation_en?.text ?? null;
  if (english !== null && english.trim() !== "")
    return { text: english, muted: false, lang: "en" };
  const { text, muted } = originalText(report);
  return {
    text,
    muted,
    lang: muted ? undefined : (report.language ?? undefined),
  };
}

interface RowProps {
  report: QueueItem;
  onOpen: (path: string) => void;
}

function ReportRowView({ report, onOpen }: RowProps) {
  const { text, muted, lang } = rowText(report);
  const view = aiView(report);
  const reviewed = report.review !== null;
  // Once a person has decided, the badge shows the decision, not the suggestion.
  const severity = reviewed ? report.severity : view.severity;
  const level = SEVERITY_SCALE.find((item) => item.level === severity);
  const severityLabel =
    severity === null
      ? messages.severityNone
      : messages.severity(severity, level?.label.toLowerCase() ?? "");
  const path = reviewPath(report.report_id);
  const open = (event: MouseEvent<HTMLAnchorElement>): void => {
    if (
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    )
      return;
    event.preventDefault();
    onOpen(path);
  };
  return (
    <li className="row">
      <span
        className={`sev num ${severity === null ? "sev--none" : `sev--${severity}`}`}
        role="img"
        aria-label={severityLabel}
      >
        {severity ?? "?"}
      </span>
      <div className="row__main">
        <a
          className={`row__text row__link${muted ? " row__text--muted" : ""}`}
          href={path}
          lang={lang}
          onClick={open}
        >
          {text}
        </a>
        <p className="row__meta">{metaLine(report)}</p>
      </div>
      <div className="row__ai">
        {reviewed && report.category !== null ? (
          <>
            <span className="row__meta">{messages.reviewedTitle}</span>
            <span className="row__ai-value">
              {categoryLabel(report.category)}
            </span>
          </>
        ) : (
          <>
            <span className="row__meta">{messages.aiSuggests}</span>
            <span className="row__ai-value">{view.summary}</span>
          </>
        )}
        {!reviewed && report.rank_reason !== "" && (
          <span className="row__meta">{report.rank_reason}</span>
        )}
      </div>
      <div className="row__side">
        {report.linked_count > 0 && (
          <span className="chip chip--blue">
            {messages.linkedChip(report.linked_count)}
          </span>
        )}
        <StatusChip
          status={report.status}
          needsManualReview={view.needsManualReview}
        />
      </div>
    </li>
  );
}

export const ReportRow = memo(ReportRowView);
