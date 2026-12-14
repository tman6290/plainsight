import { t } from "../i18n/index.js";
import type { OutboxItem } from "../lib/outbox.js";
import type { ReviewStatus } from "../lib/reviewStatus.js";
import {
  IconAlert,
  IconArrowUp,
  IconCheck,
  IconClock,
  IconDash,
  IconEye,
} from "./icons.js";

/**
 * Icon plus word, so colour never carries the meaning alone. Announces
 * changes. Once the server has the report, the coordinator's outcome takes
 * over from the phone's own sending status (design/DESIGN.md, section 8).
 */
export function StatusChip({
  status,
  review = null,
}: {
  status: OutboxItem["status"];
  review?: ReviewStatus | null;
}) {
  if (status === "sent" && review !== null) {
    if (review === "rejected")
      return (
        <span role="status" className="chip chip--rejected">
          <IconDash size={14} stroke={2.4} />
          {t("status.rejected")}
        </span>
      );
    if (review === "confirmed" || review === "corrected" || review === "merged")
      return (
        <span role="status" className="chip chip--confirmed">
          <IconCheck size={14} stroke={2.4} />
          {t(review === "merged" ? "status.merged" : "status.confirmed")}
        </span>
      );
  }
  return (
    <span role="status" className={`chip chip--${status}`}>
      {status === "waiting" && <IconClock size={14} stroke={2.4} />}
      {status === "sending" && <IconArrowUp size={14} stroke={2.4} />}
      {status === "sent" && <IconEye size={14} stroke={2.4} />}
      {status === "failed" && <IconAlert size={14} stroke={2.4} />}
      {t(`status.${status}`)}
    </span>
  );
}
