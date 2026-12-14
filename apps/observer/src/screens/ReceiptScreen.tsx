import { lazy, Suspense, useCallback, useEffect, useState } from "react";
import {
  encodeSignedReceipt,
  shortFingerprint,
  signedReceiptSchema,
  type SignedReceipt,
} from "@plainsight/shared";
import { IconBack, IconCheck } from "../components/icons.js";
import { ReceiptCheck } from "../components/ReceiptCheck.js";
import { formatWhen } from "../format.js";
import { t } from "../i18n/index.js";
import { useOutboxItems } from "../lib/outbox.js";
import { idbQueueStore } from "../lib/queue.js";
import {
  browserTrust,
  checkReceipt,
  type ReceiptStatus,
} from "../lib/trust.js";
import { navigate, useFragment } from "../router.js";
import { kindLabel } from "./ReportsScreen.js";

// The QR library loads with this screen, not with the app (first-load budget).
const QrCode = lazy(() => import("../components/QrCode.js"));

type Loaded =
  | { kind: "loading" }
  | { kind: "none" }
  | { kind: "ready"; signed: SignedReceipt; matches: boolean };

/**
 * One report's receipt: what the server signed when it received the report.
 * The phone checks the signature itself, with no network once the server key
 * is cached, and then checks the receipt against the public log.
 * The screen shows no report text: the phone no longer holds any (S5.3).
 */
export function ReceiptScreen() {
  const reportId = useFragment();
  const item = useOutboxItems().find((entry) => entry.report_id === reportId);
  const [loaded, setLoaded] = useState<Loaded>({ kind: "loading" });
  const [status, setStatus] = useState<ReceiptStatus | { kind: "checking" }>({
    kind: "checking",
  });
  const [details, setDetails] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let live = true;
    setLoaded({ kind: "loading" });
    void idbQueueStore
      .acks()
      .then((acks) => {
        if (!live) return;
        const ack = acks.find((entry) => entry.report_id === reportId);
        const parsed = signedReceiptSchema.safeParse(ack?.receipt);
        setLoaded(
          parsed.success
            ? {
                kind: "ready",
                signed: parsed.data,
                matches: ack?.receipt_matches !== false,
              }
            : { kind: "none" },
        );
      })
      .catch(() => live && setLoaded({ kind: "none" }));
    return () => {
      live = false;
    };
  }, [reportId]);

  const check = useCallback(async () => {
    if (loaded.kind !== "ready") return;
    setStatus({ kind: "checking" });
    if (!loaded.matches) {
      setStatus({ kind: "failed", reason: "receipt_mismatch" });
      return;
    }
    try {
      setStatus(
        await checkReceipt(browserTrust, loaded.signed, navigator.onLine),
      );
    } catch {
      setStatus({ kind: "failed", reason: "other" });
    }
  }, [loaded]);

  useEffect(() => {
    void check();
  }, [check]);

  const head = (
    <header className="page__head page__head--back">
      <button
        type="button"
        className="iconbtn"
        aria-label={t("receipt.back")}
        onClick={() => navigate("/reports")}
      >
        <IconBack size={24} />
      </button>
      <h1 className="page__title">{t("receipt.title")}</h1>
    </header>
  );

  if (loaded.kind !== "ready") {
    return (
      <div className="page page--narrow">
        {head}
        <div className="page__body">
          <p className="notice" role="status">
            {loaded.kind === "loading"
              ? t("receipt.loading")
              : t("receipt.none")}
          </p>
        </div>
      </div>
    );
  }

  const { receipt, signature } = loaded.signed;
  const link = `${location.origin}/verify#${encodeSignedReceipt(loaded.signed)}`;

  async function copy(): Promise<void> {
    try {
      await navigator.clipboard.writeText(
        JSON.stringify({ receipt, signature }, null, 2),
      );
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="page page--narrow">
      {head}
      <div className="page__body">
        <section className="receipt">
          <div className="receipt__head">
            <span className="receipt__tick">
              <IconCheck size={22} stroke={2.6} />
            </span>
            <span className="receipt__headtext">
              <strong className="receipt__title">
                {t("receipt.received")}
              </strong>
              <span className="card__meta">
                {item ? `${kindLabel(item)} · ` : ""}
                <time dateTime={receipt.received_at}>
                  {formatWhen(receipt.received_at)}
                </time>
              </span>
            </span>
          </div>
          <Suspense fallback={<div className="qr qr--loading" />}>
            <QrCode text={link} label={t("receipt.qrLabel")} />
          </Suspense>
          <dl className="facts">
            {item && (
              <>
                <dt>{t("receipt.unit")}</dt>
                <dd>{item.pu_id}</dd>
              </>
            )}
            <dt>{t("receipt.logEntry")}</dt>
            <dd className="num">#{receipt.audit_seq}</dd>
            <dt>{t("receipt.fingerprint")}</dt>
            <dd className="num facts__wide">
              {shortFingerprint(receipt.payload_sha256)}
            </dd>
          </dl>
        </section>

        <ReceiptCheck status={status} />

        <p className="notice">{t("receipt.limit")}</p>

        {details && (
          <section className="panel" aria-label={t("receipt.detailsTitle")}>
            <h2 className="panel__title">{t("receipt.detailsTitle")}</h2>
            <dl className="details">
              <dt>{t("receipt.d.report")}</dt>
              <dd>{receipt.report_id}</dd>
              <dt>{t("receipt.d.received")}</dt>
              <dd>{receipt.received_at}</dd>
              <dt>{t("receipt.d.payload")}</dt>
              <dd>{receipt.payload_sha256}</dd>
              <dt>{t("receipt.d.entry")}</dt>
              <dd>
                #{receipt.audit_seq} · {receipt.audit_entry_hash}
              </dd>
              <dt>{t("receipt.d.key")}</dt>
              <dd>{receipt.server_key_id}</dd>
              <dt>{t("receipt.d.signature")}</dt>
              <dd>{signature}</dd>
            </dl>
            <p className="panel__text">{t("receipt.detailsHelp")}</p>
            <button
              type="button"
              className="btn btn--secondary"
              onClick={() => void copy()}
            >
              {copied ? t("receipt.copied") : t("receipt.copy")}
            </button>
            <span role="status" className="sr-only">
              {copied ? t("receipt.copied") : ""}
            </span>
          </section>
        )}

        <div className="stack-end">
          <button
            type="button"
            className="btn btn--primary"
            disabled={status.kind === "checking"}
            onClick={() => void check()}
          >
            {t("receipt.checkAgain")}
          </button>
          <button
            type="button"
            className="btn btn--secondary"
            aria-expanded={details}
            onClick={() => setDetails((open) => !open)}
          >
            {details ? t("receipt.hideDetails") : t("receipt.showDetails")}
          </button>
        </div>
      </div>
    </div>
  );
}
