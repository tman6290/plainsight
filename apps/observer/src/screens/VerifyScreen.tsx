import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  decodeSignedReceipt,
  shortFingerprint,
  type SignedReceipt,
} from "@plainsight/shared";
import { Mark } from "../components/Mark.js";
import { ReceiptCheck } from "../components/ReceiptCheck.js";
import { formatWhen } from "../format.js";
import { t } from "../i18n/index.js";
import {
  browserTrust,
  checkReceipt,
  type ReceiptStatus,
} from "../lib/trust.js";
import { useFragment } from "../router.js";

type State =
  | { kind: "idle" }
  | { kind: "unreadable" }
  | {
      kind: "receipt";
      signed: SignedReceipt;
      status: ReceiptStatus | { kind: "checking" };
    };

/**
 * A public page: anyone holding a receipt can check it here, with no invite
 * and no sign-in. The receipt arrives in the address after `#` (the QR code
 * on a phone carries such a link) or by paste. The page checks the server's
 * signature, finds the log entry the receipt names and recomputes the chain
 * to the latest checkpoint. It shows no report text: a receipt holds none.
 */
export function VerifyScreen() {
  const fragment = useFragment();
  const [text, setText] = useState("");
  const [state, setState] = useState<State>({ kind: "idle" });
  const run = useRef(0);

  async function verify(input: string): Promise<void> {
    const signed = decodeSignedReceipt(input);
    if (!signed) {
      setState({ kind: "unreadable" });
      return;
    }
    const mine = (run.current += 1);
    setState({ kind: "receipt", signed, status: { kind: "checking" } });
    let status: ReceiptStatus;
    try {
      status = await checkReceipt(browserTrust, signed, navigator.onLine);
    } catch {
      status = { kind: "failed", reason: "other" };
    }
    if (run.current === mine) setState({ kind: "receipt", signed, status });
  }

  // A receipt in the address: check it at once.
  useEffect(() => {
    if (fragment) {
      setText(fragment);
      void verify(fragment);
    }
  }, [fragment]);

  function onSubmit(event: FormEvent): void {
    event.preventDefault();
    void verify(text);
  }

  return (
    <div className="page page--narrow">
      <header className="page__head">
        <Mark size={30} />
        <h1 className="page__title">{t("verify.title")}</h1>
      </header>
      <div className="page__body">
        <p className="notice">{t("verify.intro")}</p>
        <form className="field" onSubmit={onSubmit}>
          <label
            className="field__label field__label--strong"
            htmlFor="receipt"
          >
            {t("verify.label")}
          </label>
          <textarea
            id="receipt"
            className="textarea textarea--code"
            rows={5}
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
            value={text}
            onChange={(event) => setText(event.target.value)}
          />
          <button
            type="submit"
            className="btn btn--primary"
            disabled={
              text.trim().length === 0 ||
              (state.kind === "receipt" && state.status.kind === "checking")
            }
          >
            {t("verify.check")}
          </button>
        </form>

        {state.kind === "unreadable" && (
          <div role="alert" className="banner banner--alert">
            <span>{t("verify.unreadable")}</span>
          </div>
        )}

        {state.kind === "receipt" && (
          <>
            <section className="receipt" aria-label={t("verify.resultTitle")}>
              <dl className="facts">
                <dt>{t("verify.report")}</dt>
                <dd className="num facts__wide">
                  {state.signed.receipt.report_id}
                </dd>
                <dt>{t("verify.received")}</dt>
                <dd>
                  <time dateTime={state.signed.receipt.received_at}>
                    {formatWhen(state.signed.receipt.received_at)}
                  </time>
                </dd>
                <dt>{t("receipt.logEntry")}</dt>
                <dd className="num">#{state.signed.receipt.audit_seq}</dd>
                <dt>{t("receipt.fingerprint")}</dt>
                <dd className="num facts__wide">
                  {shortFingerprint(state.signed.receipt.payload_sha256)}
                </dd>
                <dt>{t("verify.key")}</dt>
                <dd className="num facts__wide">
                  {shortFingerprint(state.signed.receipt.server_key_id)}
                </dd>
              </dl>
            </section>
            <ReceiptCheck status={state.status} />
          </>
        )}

        <p className="notice">{t("receipt.limit")}</p>
        <p className="fine">{t("verify.noText")}</p>
      </div>
    </div>
  );
}
