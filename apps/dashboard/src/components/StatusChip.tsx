import type { ReportStatus } from "@plainsight/shared";
import { messages } from "../messages.js";

function Icon({ path }: { path: string }) {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={path} />
    </svg>
  );
}

const CLOCK = "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M12 7v5l3 2";
const CHECK = "M5 12.5l4.5 4.5L19 7.5";
const DASH = "M6 12h12";

/** A report's status as an icon and a word: colour never carries it alone. */
export function StatusChip({
  status,
  needsManualReview = false,
}: {
  status: ReportStatus;
  needsManualReview?: boolean;
}) {
  if (status === "received" || status === "in_review") {
    return (
      <span className="chip chip--amber">
        <Icon path={CLOCK} />
        {needsManualReview
          ? messages.needsManualReview
          : messages.statusLabels[status]}
      </span>
    );
  }
  if (status === "rejected") {
    return (
      <span className="chip chip--neutral">
        <Icon path={DASH} />
        {messages.statusLabels.rejected}
      </span>
    );
  }
  return (
    <span className="chip chip--green">
      <Icon path={CHECK} />
      {messages.statusLabels[status]}
    </span>
  );
}
