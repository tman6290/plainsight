import type { MouseEvent } from "react";
import { pillState } from "../integrity.js";
import { messages } from "../messages.js";
import { useIntegrity, useNow } from "../useIntegrity.js";

interface IntegrityPillProps {
  onNavigate: (path: string) => void;
}

function ShieldIcon() {
  return (
    <svg
      width="18"
      height="18"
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

/** The log's state at a glance, with a link to the Integrity page. */
export function IntegrityPill({ onNavigate }: IntegrityPillProps) {
  const { status } = useIntegrity();
  const now = useNow();
  const state = pillState(status, now);
  if (state.kind === "hidden") return null;

  const go = (event: MouseEvent<HTMLAnchorElement>): void => {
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
    onNavigate("/integrity");
  };

  const modifier =
    state.kind === "alert"
      ? "pill--alarm"
      : state.kind === "unchecked"
        ? "pill--neutral"
        : "pill--ok";
  const text =
    state.kind === "intact"
      ? state.text
      : state.kind === "alert"
        ? messages.pillAlert
        : messages.pillNotChecked;

  return (
    <a className={`pill ${modifier}`} href="/integrity" onClick={go}>
      <ShieldIcon />
      {text}
    </a>
  );
}
