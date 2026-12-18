import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type MouseEvent,
} from "react";
import {
  CATEGORIES,
  languageByCode,
  REJECT_REASONS,
  SEVERITY_SCALE,
  type RejectReasonCode,
  type ReportDetail,
  type Review,
  type ReviewAction,
  type ReviewRequest,
} from "@plainsight/shared";
import { aiView, categoryLabel, modelLines, percent } from "./ai.js";
import { audioUrl, fetchReport, postReview } from "./api.js";
import { Layout } from "./components/Layout.js";
import { reviewPath } from "./components/ReportRow.js";
import { MergeDialog, RejectDialog } from "./components/ReviewDialogs.js";
import type { NavProps } from "./components/Sidebar.js";
import { StatusChip } from "./components/StatusChip.js";
import { ApiRequestError, isTransientStatus } from "./errors.js";
import { formatDateTime, formatReceived } from "./format.js";
import { messages } from "./messages.js";
import { useSession } from "./session.js";
import { useIntegrity } from "./useIntegrity.js";

const REFRESH_MS = 10_000;
const SPEEDS = [1, 1.5, 0.75] as const;

type Load =
  | { kind: "loading" }
  | { kind: "missing" }
  | { kind: "failed" }
  | { kind: "ready"; detail: ReportDetail };

function plainClick(event: MouseEvent<HTMLAnchorElement>): boolean {
  return !(
    event.button !== 0 ||
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey
  );
}

function severityWords(severity: number): string {
  const level = SEVERITY_SCALE.find((item) => item.level === severity);
  return messages.severity(severity, level?.label.toLowerCase() ?? "");
}

function AudioCard({ detail }: { detail: ReportDetail }) {
  const { report } = detail;
  const player = useRef<HTMLAudioElement | null>(null);
  const [speed, setSpeed] = useState(0);
  const rate = SPEEDS[speed] ?? 1;
  useEffect(() => {
    if (player.current) player.current.playbackRate = rate;
  }, [rate]);
  if (report.audio_deleted) {
    return (
      <section className="card desk__audio" aria-labelledby="audio-title">
        <h2 id="audio-title" className="card__title">
          {messages.audioTitle}
        </h2>
        <p className="deleted">{messages.audioDeleted}</p>
        <span className="meta">{messages.audioDeletedNote}</span>
      </section>
    );
  }
  if (!report.has_audio) return null;
  return (
    <section className="card desk__audio" aria-labelledby="audio-title">
      <h2 id="audio-title" className="card__title">
        {messages.audioTitle}
      </h2>
      <div className="player">
        <audio
          ref={player}
          className="player__audio"
          controls
          preload="none"
          src={audioUrl(report.report_id)}
          aria-label={messages.audioPlayer}
        />
        <button
          type="button"
          className="player__speed num"
          aria-label={messages.audioSpeed(`${rate}×`)}
          onClick={() => setSpeed((speed + 1) % SPEEDS.length)}
        >
          {rate}×
        </button>
      </div>
      <span className="meta">
        {messages.audioRetention(detail.retention_hours)}
      </span>
    </section>
  );
}

function DecisionSummary({
  review,
  detail,
}: {
  review: Review;
  detail: ReportDetail;
}) {
  const target = detail.related.find(
    (other) => other.report_id === review.merged_into,
  );
  const reason = REJECT_REASONS.find(
    (item) => item.code === review.reason_code,
  );
  return (
    <div className="decision">
      <p className="decision__line">
        <strong>{messages.actionLabels[review.action]}</strong>{" "}
        <span className="meta">
          {messages.reviewedBy(
            review.reviewed_by,
            formatDateTime(review.created_at),
          )}
        </span>
      </p>
      {review.category !== null && review.severity !== null && (
        <p className="decision__line">
          {messages.decisionLine(
            categoryLabel(review.category),
            review.severity,
          )}
        </p>
      )}
      <p className="meta">
        {review.ai_category !== null && review.ai_severity !== null
          ? messages.aiHad(
              categoryLabel(review.ai_category),
              review.ai_severity,
            )
          : messages.aiHadNone}
      </p>
      {review.merged_into !== null && (
        <p className="decision__line">
          {messages.mergedWith(
            target ? formatDateTime(target.captured_at) : "",
          )}
        </p>
      )}
      {review.reason_code !== null && (
        <p className="decision__line">
          {messages.rejectedBecause(reason?.label ?? review.reason_code)}
        </p>
      )}
      {review.reason_note !== null && (
        <p className="decision__line">
          {messages.noteLine(review.reason_note)}
        </p>
      )}
    </div>
  );
}

function SignatureBanner({
  detail,
  onNavigate,
}: {
  detail: ReportDetail;
  onNavigate: (path: string) => void;
}) {
  const last = useIntegrity().status?.last ?? null;
  const flagged =
    last?.reports.failures.some(
      (failure) => failure.report_id === detail.report.report_id,
    ) ?? false;
  if (flagged) {
    return (
      <div className="sig sig--alarm desk__sig" role="alert">
        <span>
          <strong>{messages.sigFailed}</strong> {messages.sigFailedBody}{" "}
          <a
            className="sig__link"
            href="/integrity"
            onClick={(event) => {
              if (!plainClick(event)) return;
              event.preventDefault();
              onNavigate("/integrity");
            }}
          >
            {messages.sigOpenIntegrity}
          </a>
        </span>
      </div>
    );
  }
  const covered =
    last !== null && detail.report.received_at <= last.checked_at && last.ok;
  // A failed check that does not name this report still leaves it unproven.
  return (
    <div
      className={`sig desk__sig ${covered ? "sig--ok" : "sig--neutral"}`}
      role="status"
    >
      <svg
        width="22"
        height="22"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M12 3l7 3v5c0 4.5-3 8.5-7 10-4-1.500-7-5.500-7-10V6l7-3z" />
        {covered && <path d="M9 12l2.200 2.200L15.500 10" />}
      </svg>
      <span>
        <strong>{covered ? messages.sigValid : messages.sigUnchecked}</strong>{" "}
        {covered
          ? messages.sigValidBody(detail.audit_seq)
          : messages.sigUncheckedBody}
      </span>
    </div>
  );
}

interface DeskProps {
  detail: ReportDetail;
  onNavigate: (path: string) => void;
  onSaved: (action: ReviewAction) => void;
  onConflict: () => void;
}

function Desk({ detail, onNavigate, onSaved, onConflict }: DeskProps) {
  const { session, expire } = useSession();
  const { report } = detail;
  const triage = report.ai?.triage ?? null;
  const aiCategory = triage?.category ?? null;
  const aiSeverity = triage?.severity ?? null;
  const machineEnglish = report.ai?.translation_en?.text ?? null;
  const latest = detail.reviews[0] ?? null;
  const decided = latest !== null && latest.action !== "reject" ? latest : null;

  const [category, setCategory] = useState("");
  const [severity, setSeverity] = useState<number | null>(null);
  const [fixing, setFixing] = useState(false);
  const [fixText, setFixText] = useState("");
  const [dialog, setDialog] = useState<"reject" | "merge" | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [hint, setHint] = useState("");

  // The form starts from the latest decision, or from the AI's suggestion.
  // It starts again when either changes, and for each new report.
  const formKey = [
    report.report_id,
    latest?.review_id ?? "none",
    aiCategory,
    aiSeverity,
  ].join("|");
  useEffect(() => {
    setCategory(decided?.category ?? aiCategory ?? "");
    setSeverity(decided?.severity ?? aiSeverity);
    setFixing(false);
    setFixText(decided?.translation_text ?? machineEnglish ?? "");
    setDialog(null);
    setError("");
    setHint("");
    // formKey names each input this effect reads.
  }, [formKey]);

  const english = latest?.translation_text ?? machineEnglish;
  const fixed = fixing ? fixText.trim() : "";
  const textChanged = fixed !== "" && fixed !== (machineEnglish ?? "");
  const hasSuggestion = aiCategory !== null && aiSeverity !== null;
  const matchesAi = category === aiCategory && severity === aiSeverity;
  const chosen = category !== "" && severity !== null;
  const canConfirm = hasSuggestion && matchesAi && !textChanged;
  const canCorrect = chosen && (!matchesAi || textChanged);

  const submit = useCallback(
    (body: ReviewRequest): void => {
      setPending(true);
      setError("");
      setHint("");
      postReview(session.csrf_token, report.report_id, body).then(
        () => {
          setPending(false);
          setDialog(null);
          onSaved(body.action);
        },
        (failure: unknown) => {
          setPending(false);
          if (failure instanceof ApiRequestError) {
            if (failure.status === 401) {
              expire();
              return;
            }
            if (failure.code === "review_conflict") {
              setDialog(null);
              onConflict();
              return;
            }
          }
          setError(messages.reviewFailed);
        },
      );
    },
    [session.csrf_token, report.report_id, expire, onSaved, onConflict],
  );

  const expected = latest?.review_id ?? null;
  const confirm = (): void => {
    if (pending) return;
    if (!canConfirm) {
      setHint(
        hasSuggestion
          ? messages.confirmChanged
          : messages.confirmNeedsSuggestion,
      );
      return;
    }
    submit({ action: "confirm", expected_latest_review_id: expected });
  };
  const correct = (): void => {
    if (pending) return;
    if (!chosen || severity === null) {
      setHint(messages.chooseBoth);
      return;
    }
    if (!canCorrect) {
      setHint(messages.correctionNeedsChange);
      return;
    }
    submit({
      action: "correct",
      category,
      severity,
      translation_text: textChanged ? fixed : null,
      expected_latest_review_id: expected,
    });
  };
  const openMerge = (): void => {
    if (pending) return;
    if (!chosen) {
      setHint(messages.chooseBoth);
      return;
    }
    setError("");
    setDialog("merge");
  };
  const openReject = (): void => {
    if (pending) return;
    setError("");
    setDialog("reject");
  };

  // C, E, M and R, when no field has focus and no dialog is open.
  const actions = useRef({ confirm, correct, openMerge, openReject });
  actions.current = { confirm, correct, openMerge, openReject };
  const dialogOpen = dialog !== null;
  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (dialogOpen || event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target;
      if (
        target instanceof HTMLElement &&
        (target.isContentEditable ||
          ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName))
      )
        return;
      if (document.querySelector("dialog[open]")) return;
      const key = event.key.toLowerCase();
      if (key === "c") actions.current.confirm();
      else if (key === "e") actions.current.correct();
      else if (key === "m") actions.current.openMerge();
      else if (key === "r") actions.current.openReject();
      else return;
      event.preventDefault();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [dialogOpen]);

  const view = aiView(report);
  const models = modelLines(report);
  const linked = detail.related.filter((other) => other.linked);
  const languageName = report.language
    ? languageByCode(report.language).name
    : messages.languageNotSet;
  const original =
    report.text !== null && report.text.trim() !== ""
      ? { text: report.text, typed: true }
      : report.ai?.transcript && report.ai.transcript.text.trim() !== ""
        ? { text: report.ai.transcript.text, typed: false }
        : null;
  const openOther =
    (path: string) =>
    (event: MouseEvent<HTMLAnchorElement>): void => {
      if (!plainClick(event)) return;
      event.preventDefault();
      onNavigate(path);
    };

  return (
    <div className="desk">
      <div className="desk__col desk__col--evidence">
        <AudioCard detail={detail} />

        <section className="card desk__said" aria-labelledby="said-title">
          <h2 id="said-title" className="card__title">
            {messages.saidTitle}{" "}
            <span className="meta meta--plain">
              ·{" "}
              {original?.typed === true
                ? messages.saidTyped(languageName)
                : messages.saidTranscribed(languageName)}
            </span>
          </h2>
          {original ? (
            <p className="reading" lang={report.language ?? undefined}>
              {original.text}
            </p>
          ) : (
            <p className="reading reading--muted">
              {report.input_mode === "voice"
                ? report.ai?.state === "queued" ||
                  report.ai?.state === "running"
                  ? messages.voiceNotTranscribed
                  : messages.transcriptUnclear
                : messages.noText}
            </p>
          )}
        </section>

        {/* A report already in English needs no second card. */}
        {(english !== null || report.language !== "en") && (
          <section
            className="card desk__english"
            aria-labelledby="english-title"
          >
            <h2 id="english-title" className="card__title">
              {messages.englishTitle}{" "}
              {english !== null && (
                <span className="meta meta--plain">
                  ·{" "}
                  {latest?.translation_text
                    ? messages.englishHuman
                    : messages.englishMachine}
                </span>
              )}
            </h2>
            {english !== null ? (
              <p className="reading" lang="en">
                {english}
              </p>
            ) : (
              <p className="reading reading--muted">{messages.englishNone}</p>
            )}
            {latest?.translation_text && machineEnglish !== null && (
              <p className="meta">
                {messages.machineSaid} <span lang="en">{machineEnglish}</span>
              </p>
            )}
            <span className="meta">{messages.englishNote}</span>
          </section>
        )}

        {linked.length > 0 && (
          <section className="card desk__linked" aria-labelledby="linked-title">
            <h2 id="linked-title" className="card__title">
              {messages.linkedTitle(linked.length, detail.window_minutes)}
            </h2>
            <ul className="linked">
              {linked.map((other) => (
                <li key={other.report_id}>
                  <a
                    className="linked__item"
                    href={reviewPath(other.report_id)}
                    onClick={openOther(reviewPath(other.report_id))}
                  >
                    <span lang="en">{other.snippet || messages.noText}</span>
                    <span className="meta">
                      {[
                        formatDateTime(other.captured_at),
                        other.category ? categoryLabel(other.category) : null,
                        messages.statusLabels[other.status].toLowerCase(),
                      ]
                        .filter((part) => part !== null)
                        .join(" · ")}
                    </span>
                  </a>
                </li>
              ))}
            </ul>
            <span className="meta">
              {messages.linkedRule(detail.window_minutes)}
            </span>
          </section>
        )}
      </div>

      <div className="desk__col desk__col--decision">
        <section className="card card--ai desk__ai" aria-labelledby="ai-title">
          <div className="card__head">
            <h2 id="ai-title" className="card__title">
              {messages.aiTitle}
            </h2>
            <StatusChip
              status={report.status}
              needsManualReview={view.needsManualReview}
            />
          </div>
          {triage && aiCategory !== null && aiSeverity !== null ? (
            <>
              <div className="suggestion">
                <span
                  className={`sev sev--lg num sev--${aiSeverity}`}
                  role="img"
                  aria-label={severityWords(aiSeverity)}
                >
                  {aiSeverity}
                </span>
                <span className="suggestion__text">
                  <strong className="suggestion__category">
                    {categoryLabel(aiCategory)}
                  </strong>
                  <span className="meta">{severityWords(aiSeverity)}</span>
                </span>
              </div>
              <div className="confidence">
                <div className="confidence__row">
                  <span>{messages.confidenceLabel}</span>
                  <strong className="num">{percent(triage.confidence)}</strong>
                </div>
                <progress
                  className="ai__meter"
                  max={100}
                  value={Math.round(triage.confidence * 100)}
                  aria-label={messages.confidenceAria(
                    percent(triage.confidence),
                  )}
                />
              </div>
              <p>
                {messages.reasonPrefix} {triage.reason}
              </p>
            </>
          ) : (
            <div className="suggestion">
              <span
                className="sev sev--lg num sev--none"
                role="img"
                aria-label={messages.severityNone}
              >
                ?
              </span>
              <span className="suggestion__text">
                <strong className="suggestion__category">
                  {messages.aiNoSuggestion}
                </strong>
                <span className="meta">
                  {view.kind === "working"
                    ? report.status === "received" ||
                      report.status === "in_review"
                      ? messages.aiPendingBody
                      : messages.aiPendingDecided
                    : view.kind === "failed"
                      ? messages.aiFailed
                      : messages.aiNoSuggestionBody}
                </span>
              </span>
            </div>
          )}
          {models.length > 0 && (
            <span className="meta meta--wrap">{models.join(" · ")}</span>
          )}
        </section>

        {latest !== null && (
          <section
            className="card desk__reviewed"
            aria-labelledby="reviewed-title"
          >
            <h2 id="reviewed-title" className="card__title">
              {messages.reviewedTitle}
            </h2>
            <DecisionSummary review={latest} detail={detail} />
            {detail.reviews.length > 1 && (
              <details className="history">
                <summary className="history__summary">
                  {messages.historyTitle}
                </summary>
                {detail.reviews.slice(1).map((review) => (
                  <DecisionSummary
                    key={review.review_id}
                    review={review}
                    detail={detail}
                  />
                ))}
              </details>
            )}
          </section>
        )}

        <section
          className="card desk__decision"
          aria-labelledby="decision-title"
        >
          <h2 id="decision-title" className="card__title">
            {latest === null ? messages.decisionTitle : messages.decisionChange}
          </h2>
          <div className="field">
            <label
              className="field__label field__label--plain"
              htmlFor="category"
            >
              {messages.categoryLabel}
            </label>
            <select
              id="category"
              className="input input--select"
              value={category}
              onChange={(event) => {
                setCategory(event.target.value);
                setHint("");
              }}
            >
              <option value="" disabled>
                {messages.categoryChoose}
              </option>
              {CATEGORIES.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <span
              className="field__label field__label--plain"
              id="severity-label"
            >
              {messages.severityLabel}
            </span>
            <div
              className="severity-picker"
              role="group"
              aria-labelledby="severity-label"
            >
              {SEVERITY_SCALE.map((item) => (
                <button
                  key={item.level}
                  type="button"
                  className={`severity-picker__btn num${
                    severity === item.level ? ` sev--${item.level}` : ""
                  }`}
                  aria-pressed={severity === item.level}
                  aria-label={severityWords(item.level)}
                  title={item.description}
                  onClick={() => {
                    setSeverity(item.level);
                    setHint("");
                  }}
                >
                  {item.level}
                </button>
              ))}
            </div>
          </div>
          {fixing ? (
            <div className="field">
              <label
                className="field__label field__label--plain"
                htmlFor="fix-text"
              >
                {messages.fixEnglishLabel}
              </label>
              <textarea
                id="fix-text"
                className="input input--area"
                rows={4}
                lang="en"
                autoComplete="off"
                value={fixText}
                onChange={(event) => {
                  setFixText(event.target.value);
                  setHint("");
                }}
              />
              <span className="meta">{messages.fixEnglishHint}</span>
            </div>
          ) : (
            <button
              type="button"
              className="link-btn"
              onClick={() => setFixing(true)}
            >
              {messages.fixEnglish}
            </button>
          )}

          <button
            type="button"
            className="btn-primary desk__confirm"
            aria-disabled={!canConfirm || pending}
            aria-keyshortcuts="c"
            onClick={confirm}
          >
            {pending && dialog === null ? messages.saving : messages.confirm}
            <kbd className="key" aria-hidden="true">
              C
            </kbd>
          </button>
          <div className="desk__pair">
            <button
              type="button"
              className="btn-secondary"
              aria-disabled={!canCorrect || pending}
              aria-keyshortcuts="e"
              onClick={correct}
            >
              {messages.saveCorrection}
              <kbd className="key" aria-hidden="true">
                E
              </kbd>
            </button>
            <button
              type="button"
              className="btn-secondary"
              aria-disabled={!chosen || pending}
              aria-keyshortcuts="m"
              onClick={openMerge}
            >
              {messages.merge}
              <kbd className="key" aria-hidden="true">
                M
              </kbd>
            </button>
          </div>
          <button
            type="button"
            className="btn-caution btn-caution--outline desk__reject"
            aria-disabled={pending}
            aria-keyshortcuts="r"
            onClick={openReject}
          >
            {messages.rejectWithReason}
            <kbd className="key" aria-hidden="true">
              R
            </kbd>
          </button>
          <div role="status" className="desk__hint">
            {hint !== "" && <p className="notice">{hint}</p>}
          </div>
          {error !== "" && dialog === null && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <span className="meta">{messages.decisionNote}</span>
          <span className="meta desk__keys">{messages.shortcutsHint}</span>
        </section>

        <SignatureBanner detail={detail} onNavigate={onNavigate} />
      </div>

      {dialog === "reject" && (
        <RejectDialog
          pending={pending}
          error={error}
          onCancel={() => setDialog(null)}
          onReject={(code: RejectReasonCode, note) =>
            submit({
              action: "reject",
              reason_code: code,
              reason_note: note,
              expected_latest_review_id: expected,
            })
          }
        />
      )}
      {dialog === "merge" && severity !== null && (
        <MergeDialog
          related={detail.related}
          pending={pending}
          error={error}
          onCancel={() => setDialog(null)}
          onMerge={(target) =>
            submit({
              action: "merge",
              merged_into: target,
              category,
              severity,
              expected_latest_review_id: expected,
            })
          }
        />
      )}
    </div>
  );
}

export function ReviewPage({
  reportId,
  path,
  onNavigate,
}: NavProps & { reportId: string }) {
  const { expire } = useSession();
  const [load, setLoad] = useState<Load>({ kind: "loading" });
  const [notice, setNotice] = useState("");
  const expireRef = useRef(expire);
  expireRef.current = expire;
  const heading = useRef<HTMLHeadingElement | null>(null);

  const refresh = useCallback(
    async (signal?: AbortSignal): Promise<void> => {
      try {
        const detail = await fetchReport(reportId, signal);
        if (signal?.aborted) return;
        setLoad({ kind: "ready", detail });
      } catch (error) {
        if (signal?.aborted) return;
        if (error instanceof ApiRequestError) {
          if (error.status === 401) {
            expireRef.current();
            return;
          }
          if (error.status === 404) {
            setLoad({ kind: "missing" });
            return;
          }
          // A failed refresh keeps the report on screen.
          if (isTransientStatus(error.status)) {
            setLoad((prev) =>
              prev.kind === "ready" ? prev : { kind: "failed" },
            );
            return;
          }
        }
        setLoad((prev) => (prev.kind === "ready" ? prev : { kind: "failed" }));
      }
    },
    [reportId],
  );

  useEffect(() => {
    const own = new AbortController();
    setLoad({ kind: "loading" });
    setNotice("");
    void refresh(own.signal);
    // Picks up the AI's answer, another coordinator's decision, deleted audio.
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void refresh(own.signal);
    }, REFRESH_MS);
    return () => {
      own.abort();
      window.clearInterval(timer);
    };
  }, [refresh]);

  const detail = load.kind === "ready" ? load.detail : null;
  const loadedId = detail?.report.report_id ?? null;
  useEffect(() => {
    if (loadedId !== null) heading.current?.focus();
  }, [loadedId]);

  const go =
    (target: string) =>
    (event: MouseEvent<HTMLAnchorElement>): void => {
      if (!plainClick(event)) return;
      event.preventDefault();
      onNavigate(target);
    };

  const report = detail?.report ?? null;
  const next = detail?.queue.next_report_id ?? null;
  return (
    <Layout
      total={detail?.queue.waiting ?? null}
      path={path}
      onNavigate={onNavigate}
    >
      <header className="page-bar page-bar--end">
        <div className="page-head">
          <a className="back-link" href="/" onClick={go("/")}>
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.500"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M15 5l-7 7 7 7" />
            </svg>
            {messages.backToQueue}
          </a>
          {report && (
            <>
              <h1 className="page-head__title" tabIndex={-1} ref={heading}>
                {messages.reportFrom(report.pu_id)}
              </h1>
              <p className="page-head__sub">
                {[
                  report.state,
                  report.lga,
                  report.ward,
                  report.language
                    ? languageByCode(report.language).name
                    : messages.languageNotSet,
                  report.input_mode === "voice"
                    ? messages.voice
                    : messages.typed,
                  messages.captured(formatDateTime(report.captured_at)),
                  messages.received(
                    formatReceived(report.received_at, report.captured_at),
                  ),
                ].join(" · ")}
              </p>
            </>
          )}
        </div>
        {detail && (
          <div className="page-bar__actions">
            {detail.queue.position !== null && (
              <span className="meta">
                {messages.positionOf(
                  detail.queue.position,
                  detail.queue.waiting,
                )}
              </span>
            )}
            {next !== null && (
              <a
                className="btn-next"
                href={reviewPath(next)}
                onClick={go(reviewPath(next))}
              >
                {messages.nextReport}
              </a>
            )}
          </div>
        )}
      </header>

      <div className="notice-slot" role="status">
        {notice !== "" && (
          <p
            className={
              (Object.values(messages.saved) as string[]).includes(notice)
                ? "notice notice--ok"
                : "notice"
            }
          >
            {notice}
          </p>
        )}
      </div>

      {load.kind === "loading" && (
        <p className="panel panel--quiet" role="status">
          {messages.reportLoading}
        </p>
      )}
      {(load.kind === "missing" || load.kind === "failed") && (
        <div className="panel" role="alert">
          <p className="panel__title">
            {load.kind === "missing"
              ? messages.reportMissing
              : messages.reportLoadFailed}
          </p>
          {load.kind === "failed" && (
            <button
              type="button"
              className="btn-secondary"
              onClick={() => {
                setLoad({ kind: "loading" });
                void refresh();
              }}
            >
              {messages.tryAgain}
            </button>
          )}
        </div>
      )}
      {detail && (
        <Desk
          detail={detail}
          onNavigate={onNavigate}
          onSaved={(action) => {
            setNotice(messages.saved[action]);
            void refresh();
          }}
          onConflict={() => {
            setNotice(messages.reviewConflict);
            void refresh();
          }}
        />
      )}
    </Layout>
  );
}
