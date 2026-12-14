import { formatTime } from "../format.js";
import { t, type MessageKey } from "../i18n/index.js";
import type { ReceiptStatus } from "../lib/trust.js";
import { IconAlert, IconClock, IconShield } from "./icons.js";

/** Why a check failed, in plain words. An unknown reason gets the general line. */
const REASONS: Record<string, MessageKey> = {
  bad_signature: "check.reason.signature",
  unknown_key: "check.reason.key",
  bad_checkpoint: "check.reason.checkpoint",
  entry_missing: "check.reason.entryMissing",
  entry_mismatch: "check.reason.entryMismatch",
  chain_broken: "check.reason.chain",
  checkpoint_fork: "check.reason.rewritten",
  checkpoint_rollback: "check.reason.rewritten",
  receipt_mismatch: "check.reason.otherReport",
};

/**
 * The verification banner under a receipt (design/DESIGN.md, section 7):
 * check in progress, verified, signature only, waiting for a checkpoint, and
 * the amber alarm.
 */
export function ReceiptCheck({
  status,
}: {
  status: ReceiptStatus | { kind: "checking" };
}) {
  if (status.kind === "checking") {
    return (
      <div role="status" className="banner banner--info">
        <IconClock size={22} />
        <span>{t("check.checking")}</span>
      </div>
    );
  }
  if (status.kind === "failed") {
    return (
      <div role="alert" className="banner banner--alert">
        <IconAlert size={22} />
        <span>
          <strong>{t("check.failed")}</strong>{" "}
          {t(REASONS[status.reason] ?? "check.reason.other")}
        </span>
      </div>
    );
  }
  if (status.kind === "no_key") {
    return (
      <div role="status" className="banner banner--offline">
        <IconAlert size={22} />
        <span>{t("check.noKey")}</span>
      </div>
    );
  }
  return (
    <div role="status" className="banner banner--ok">
      <IconShield size={22} />
      <span>
        <strong>{t("check.signatureValid")}</strong>{" "}
        {status.kind === "verified" &&
          t("check.matches", { time: formatTime(status.checkpoint.issued_at) })}
        {status.kind === "signature_only" && t("check.needsNetwork")}
        {status.kind === "awaiting_checkpoint" && t("check.awaiting")}
        {status.kind === "verified" && status.keyFromServer && (
          <> {t("check.keyFromServer")}</>
        )}
      </span>
    </div>
  );
}
