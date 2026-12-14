import { IconAlert, IconList, IconOffline } from "../components/icons.js";
import { Link } from "../components/Link.js";
import { StatusChip } from "../components/StatusChip.js";
import { useReviewStatuses } from "../lib/reviewStatus.js";
import { formatWhen } from "../format.js";
import { useOnline } from "../hooks.js";
import { t } from "../i18n/index.js";
import { formatClock } from "../lib/recorder.js";
import {
  getOutbox,
  hasBackgroundSync,
  QUEUE_WARNING_SIZE,
  useOutboxItems,
  type OutboxItem,
} from "../lib/outbox.js";

/** "Voice 0:38" or "Typed". */
export function kindLabel(item: OutboxItem): string {
  return item.input_mode === "voice"
    ? t("reports.voice", { time: formatClock(item.seconds ?? 0) })
    : t("reports.typed");
}

export function ReportsScreen() {
  const items = useOutboxItems();
  const reviews = useReviewStatuses();
  const online = useOnline();
  const unsent = items.filter(
    (item) => item.status === "waiting" || item.status === "sending",
  ).length;

  return (
    <div className="page page--narrow">
      <header className="page__head">
        <h1 className="page__title page__title--lg">{t("reports.title")}</h1>
      </header>
      <div className="page__body page__body--tight">
        {!online && (
          <div role="status" className="banner banner--offline">
            <IconOffline size={22} />
            <span>{t("reports.offline")}</span>
          </div>
        )}
        {unsent >= QUEUE_WARNING_SIZE && (
          <div role="status" className="banner banner--offline">
            <IconAlert size={22} />
            <span>{t("reports.queueLarge", { count: unsent })}</span>
          </div>
        )}
        {unsent > 0 && !hasBackgroundSync() && (
          <p className="notice">{t("reports.sendsOnOpen")}</p>
        )}
        {items.some((item) => item.status === "sent") && (
          <p className="notice">{t("reports.statusChecked")}</p>
        )}
        {items.length === 0 ? (
          <div className="empty">
            <span className="empty__icon">
              <IconList size={28} />
            </span>
            <p className="empty__title">{t("reports.empty")}</p>
            <p className="panel__text">{t("reports.emptyHelp")}</p>
            <Link to="/" className="btn btn--secondary">
              {t("reports.emptyAction")}
            </Link>
          </div>
        ) : (
          <ul className="cards">
            {items.map((item) => (
              <li key={item.report_id} className="card">
                <div className="card__row">
                  <span className="card__title">{item.pu_label}</span>
                  <time className="card__meta" dateTime={item.captured_at}>
                    {formatWhen(item.captured_at)}
                  </time>
                </div>
                <div className="card__row card__row--center">
                  <StatusChip
                    status={item.status}
                    review={reviews[item.report_id]?.status ?? null}
                  />
                  <span className="card__meta">{kindLabel(item)}</span>
                </div>
                {item.status === "sent" &&
                  reviews[item.report_id]?.reason_code != null && (
                    <p className="card__meta">
                      {t("reports.reasonPrefix")}{" "}
                      {t(
                        `reason.${reviews[item.report_id]?.reason_code ?? "other"}`,
                      )}
                    </p>
                  )}
                {item.status === "sent" && (
                  <div className="card__row card__row--center">
                    <Link
                      to="/receipt"
                      fragment={item.report_id}
                      className="textbtn textbtn--link"
                    >
                      {t("reports.receipt")}
                    </Link>
                  </div>
                )}
                {item.status === "failed" && item.can_retry && (
                  <div className="card__row card__row--center">
                    <span className="card__meta">
                      {t("reports.failedHelp")}
                    </span>
                    <button
                      type="button"
                      className="btn btn--secondary btn--small"
                      onClick={() => void getOutbox().retry(item.report_id)}
                    >
                      {t("reports.retry")}
                    </button>
                  </div>
                )}
                {item.status === "failed" && !item.can_retry && (
                  <p className="card__meta">
                    {item.error_code === "device_revoked" ||
                    item.error_code === "unknown_device"
                      ? t("reports.revoked")
                      : item.error_code === "report_conflict"
                        ? t("reports.conflict")
                        : t("reports.lost")}
                  </p>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
