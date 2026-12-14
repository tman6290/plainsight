import { useState, type MouseEvent, type ReactNode } from "react";
import {
  shortFingerprint,
  type AuditEntry,
  type IntegrityStatus,
  type SignedCheckpoint,
  type TamperFailure,
  type TamperReport,
} from "@plainsight/shared";
import { Layout } from "./components/Layout.js";
import type { NavProps } from "./components/Sidebar.js";
import {
  bannerBody,
  checkpointFileName,
  checkpointJson,
  displayValue,
  entryTime,
  eventLabel,
  firstFinding,
  headline,
  shortReportId,
  subline,
  verdictOf,
  whenLabel,
  type Verdict,
} from "./integrity.js";
import { reviewPath } from "./components/ReportRow.js";
import { messages } from "./messages.js";
import { useSession } from "./session.js";
import { useIntegrity, useNow } from "./useIntegrity.js";

function AlertIcon() {
  return (
    <svg
      className="banner__icon"
      width="40"
      height="40"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M12 3 2 20h20L12 3Z" />
      <path d="M12 10v4M12 17h.01" />
    </svg>
  );
}

function ShieldIcon() {
  return (
    <svg
      className="banner__icon"
      width="40"
      height="40"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M12 2 4 5v6c0 5 3.5 9 8 11 4.5-2 8-6 8-11V5l-8-3Z" />
      <path d="m9 12 2 2 4-4" />
    </svg>
  );
}

function Banner({
  verdict,
  report,
  onNavigate,
}: {
  verdict: Verdict;
  report: TamperReport | null;
  onNavigate: (path: string) => void;
}) {
  if (verdict.kind === "none") {
    return (
      <section className="panel panel--quiet" role="status">
        <p className="panel__title">{messages.noCheckYetTitle}</p>
        <p>{messages.noCheckYetBody}</p>
      </section>
    );
  }
  const ok = verdict.kind === "ok";
  const finding = firstFinding(report);
  const showLink = verdict.kind === "reports" && finding?.report_id != null;
  // The review desk of the first report flagged.
  const target =
    finding?.report_id != null ? reviewPath(finding.report_id) : "/";
  const open = (event: MouseEvent<HTMLAnchorElement>): void => {
    if (
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    ) {
      return;
    }
    event.preventDefault();
    onNavigate(target);
  };
  return (
    <section
      className={`banner ${ok ? "banner--ok" : "banner--alarm"}`}
      role={ok ? "status" : "alert"}
    >
      {ok ? <ShieldIcon /> : <AlertIcon />}
      <div className="banner__text">
        <strong className="banner__title">{headline(verdict)}</strong>
        <span className="banner__body">{bannerBody(verdict)}</span>
      </div>
      {showLink && (
        <a className="banner__link" href={target} onClick={open}>
          {messages.openReport}
        </a>
      )}
    </section>
  );
}

function TestCard({
  title,
  passed,
  chip,
  children,
}: {
  title: string;
  passed: boolean;
  chip: string;
  children: ReactNode;
}) {
  return (
    <section className="card">
      <div className="card__head">
        <h2 className="card__title">{title}</h2>
        <span className={passed ? "chip chip--green" : "chip chip--alarm"}>
          {chip}
        </span>
      </div>
      {children}
    </section>
  );
}

function TestCards({ report }: { report: TamperReport }) {
  const chainOk = report.chain.ok;
  const checkpointsOk = report.checkpoints.ok;
  const reportsOk = report.reports.ok;
  return (
    <div className="card-grid">
      <TestCard
        title={messages.test1Title}
        passed={chainOk && checkpointsOk}
        chip={chainOk && checkpointsOk ? messages.passed : messages.failed}
      >
        <p className="card__line">
          {chainOk
            ? messages.chainOkLine(report.chain.entries)
            : messages.chainBrokenLine(report.chain.broken_seq)}
        </p>
        <p className="card__line">
          {checkpointsOk
            ? messages.checkpointsOkLine(report.checkpoints.checked)
            : messages.checkpointBadLine(report.checkpoints.bad_seq)}
        </p>
      </TestCard>
      <TestCard
        title={messages.test2Title}
        passed={reportsOk}
        chip={
          reportsOk
            ? messages.passed
            : messages.failedCount(Math.max(report.reports.failed, 1))
        }
      >
        <p className="card__line">
          {messages.reportsOkLine(
            report.reports.checked,
            report.reports.failed,
          )}
        </p>
      </TestCard>
    </div>
  );
}

function WhatChanged({
  finding,
  failed,
}: {
  finding: TamperFailure;
  failed: number;
}) {
  const field = finding.field;
  const signedAt =
    finding.audit_seq === null
      ? messages.signedOriginal
      : messages.signedOriginalAt(finding.audit_seq);
  return (
    <section className="card" aria-labelledby="changed-title">
      <h2 className="card__title" id="changed-title">
        {messages.whatChanged}{" "}
        {finding.report_id !== null && (
          <span className="meta meta--plain">
            {messages.reportRef(shortReportId(finding.report_id))}
          </span>
        )}
      </h2>
      <p className="card__line">{messages.testNotes[finding.test]}</p>
      <div className="compare">
        <div className="compare__box">
          <span className="meta">{signedAt}</span>
          {field !== null && (
            <span className="compare__field">{messages.fieldLabel(field)}</span>
          )}
          <strong className="compare__value">
            {displayValue(finding.signed)}
          </strong>
        </div>
        <div className="compare__box compare__box--now">
          <span className="compare__label">{messages.storedNow}</span>
          {field !== null && (
            <span className="compare__field">{messages.fieldLabel(field)}</span>
          )}
          <strong className="compare__value">
            {displayValue(finding.stored)}
          </strong>
        </div>
      </div>
      {failed > 1 && (
        <p className="meta">{messages.moreFindings(failed - 1)}</p>
      )}
      <p className="meta">{messages.whatChangedNote}</p>
    </section>
  );
}

/** Hand the signed checkpoint to the browser as a file. Falls back to the public route in a new tab. */
function downloadCheckpoint(checkpoint: SignedCheckpoint): void {
  try {
    const blob = new Blob([checkpointJson(checkpoint)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = checkpointFileName(checkpoint);
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
  } catch {
    window.open("/v1/checkpoint", "_blank", "noopener");
  }
}

function CheckpointCard({
  status,
  now,
  isAdmin,
}: {
  status: IntegrityStatus;
  now: Date;
  isAdmin: boolean;
}) {
  const { signCheckpoint } = useIntegrity();
  const [signing, setSigning] = useState(false);
  const [note, setNote] = useState("");
  const signed = status.checkpoint;

  const sign = (): void => {
    setSigning(true);
    setNote("");
    void signCheckpoint().then((answer) => {
      setSigning(false);
      if (answer === null) setNote(messages.checkpointSignFailed);
      else if (answer.created && answer.checkpoint !== null) {
        setNote(messages.checkpointSigned(answer.checkpoint.checkpoint.seq));
      } else setNote(messages.checkpointNothingNew);
    });
  };

  return (
    <section className="card">
      <h2 className="card__title">{messages.checkpointTitle}</h2>
      {signed === null ? (
        <p className="card__line">{messages.checkpointNone}</p>
      ) : (
        <>
          <p className="card__line">
            {messages.checkpointLine(
              signed.checkpoint.seq,
              whenLabel(signed.checkpoint.issued_at, now),
            )}
          </p>
          <span className="fingerprint">
            {messages.checkpointHead(
              shortFingerprint(signed.checkpoint.head_hash),
            )}
          </span>
          <p className="meta">
            {messages.checkpointCount(status.checkpoint_count)}
          </p>
        </>
      )}
      <div className="card__actions">
        {signed !== null && (
          <button
            type="button"
            className="btn-secondary btn-secondary--small"
            onClick={() => downloadCheckpoint(signed)}
          >
            {messages.downloadCheckpoint}
          </button>
        )}
        {isAdmin && (
          <button
            type="button"
            className="btn-secondary btn-secondary--small"
            disabled={signing}
            onClick={sign}
          >
            {signing ? messages.signingCheckpoint : messages.signCheckpoint}
          </button>
        )}
      </div>
      <div role="status">{note !== "" && <p className="meta">{note}</p>}</div>
      <p className="meta">{messages.checkpointNote}</p>
    </section>
  );
}

function RecentEntries({
  entries,
  now,
}: {
  entries: readonly AuditEntry[];
  now: Date;
}) {
  return (
    <section className="card card--flush">
      <h2 className="card__title card__title--spaced">
        {messages.recentTitle}
      </h2>
      {entries.length === 0 ? (
        <p className="card__line">{messages.recentEmpty}</p>
      ) : (
        <ul className="log-list">
          {entries.map((entry) => (
            <li className="log" key={entry.seq}>
              <span>
                <strong className="num">#{entry.seq}</strong>{" "}
                {eventLabel(entry.event_type)}
              </span>
              <span className="meta">{entryTime(entry.created_at, now)}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function IntegrityPage(nav: NavProps) {
  const { session } = useSession();
  const { status, failure, running, runFailed, reload, runCheck } =
    useIntegrity();
  const now = useNow();
  const isAdmin = session.coordinator.role === "admin";
  const verdict = verdictOf(status);
  const last = status?.last ?? null;
  const finding = firstFinding(last);
  const fullError = status === null && failure !== null;
  const loading = status === null && failure === null;
  const notice =
    status !== null && failure !== null
      ? messages.connectionLost
      : runFailed
        ? messages.checkFailedToRun
        : "";

  return (
    <Layout total={null} {...nav}>
      <header className="page-bar">
        <div className="page-head">
          <h1 className="page-head__title">{messages.integrityTitle}</h1>
          <p className="page-head__sub">
            {status === null ? "" : subline(status, now)}
          </p>
        </div>
        <button
          type="button"
          className="btn-primary btn-primary--inline"
          disabled={running || status === null}
          onClick={runCheck}
        >
          {running ? messages.checking : messages.runCheck}
        </button>
      </header>

      <div className="notice-slot" role="status">
        {running && <p className="notice">{messages.checkRunning}</p>}
        {!running && notice !== "" && <p className="notice">{notice}</p>}
      </div>

      {loading && (
        <p className="panel panel--quiet" role="status">
          {messages.integrityLoading}
        </p>
      )}

      {fullError && (
        <div className="panel" role="alert">
          {failure === "transient" ? (
            <>
              <p className="panel__title">{messages.integrityLoadErrorTitle}</p>
              <p>{messages.loadErrorBody}</p>
            </>
          ) : (
            <p className="panel__title">{messages.integrityRejected}</p>
          )}
          <button type="button" className="btn-secondary" onClick={reload}>
            {messages.tryAgain}
          </button>
        </div>
      )}

      {status !== null && (
        <>
          <Banner verdict={verdict} report={last} onNavigate={nav.onNavigate} />
          {last !== null && <TestCards report={last} />}
          {finding !== null && (
            <WhatChanged finding={finding} failed={last?.reports.failed ?? 1} />
          )}
          <div className="card-grid card-grid--top">
            <CheckpointCard status={status} now={now} isAdmin={isAdmin} />
            <RecentEntries entries={status.recent_entries} now={now} />
          </div>
        </>
      )}
    </Layout>
  );
}
