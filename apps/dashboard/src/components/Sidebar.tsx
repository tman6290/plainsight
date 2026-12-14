import type { MouseEvent, RefObject } from "react";
import { APP_NAME } from "@plainsight/shared";
import { alertCount } from "../integrity.js";
import { messages } from "../messages.js";
import { useIntegrity } from "../useIntegrity.js";
import { AppMark } from "./AppMark.js";

export interface NavProps {
  path: string;
  onNavigate: (path: string) => void;
}

interface SidebarProps extends NavProps {
  open: boolean;
  total: number | null;
  username: string;
  closeRef: RefObject<HTMLButtonElement | null>;
  onClose: () => void;
  onSignOut: () => void;
}

export function Sidebar({
  open,
  total,
  path,
  username,
  closeRef,
  onClose,
  onNavigate,
  onSignOut,
}: SidebarProps) {
  const alerts = alertCount(useIntegrity().status);
  const go =
    (target: string) =>
    (event: MouseEvent<HTMLAnchorElement>): void => {
      // Leave a new-tab click to the browser; take a plain click here.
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
      onClose();
    };

  return (
    <>
      {open && <div className="scrim" aria-hidden="true" onClick={onClose} />}
      <aside
        id="sidebar"
        className={`sidebar ps-weave${open ? " is-open" : ""}`}
        aria-label={APP_NAME}
      >
        <div className="sidebar__head">
          <div className="brand">
            <AppMark />
            <span className="brand__name">{APP_NAME}</span>
          </div>
          <button
            ref={closeRef}
            type="button"
            className="icon-btn sidebar__close"
            aria-label={messages.closeMenu}
            onClick={onClose}
          >
            <svg
              width="24"
              height="24"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              aria-hidden="true"
            >
              <path d="M6 6l12 12M18 6 6 18" />
            </svg>
          </button>
        </div>
        <nav aria-label={messages.navLabel} className="nav-list">
          <a
            className="nav-item"
            href="/"
            aria-current={path === "/" ? "page" : undefined}
            onClick={go("/")}
          >
            {messages.navQueue}
            {total !== null && (
              <span
                className="count-badge"
                aria-label={messages.countLabel(total)}
              >
                {total}
              </span>
            )}
          </a>
          <a
            className="nav-item"
            href="/invites"
            aria-current={path === "/invites" ? "page" : undefined}
            onClick={go("/invites")}
          >
            {messages.navInvites}
          </a>
          <a
            className="nav-item"
            href="/integrity"
            aria-current={path === "/integrity" ? "page" : undefined}
            onClick={go("/integrity")}
          >
            {messages.navIntegrity}
            {alerts > 0 && (
              <span className="alert-badge">{messages.navAlert(alerts)}</span>
            )}
          </a>
        </nav>
        <div className="sidebar__account">
          <span>
            {messages.signedInAs}{" "}
            <strong className="sidebar__user">{username}</strong>
          </span>
          <button
            type="button"
            className="sidebar__signout"
            onClick={onSignOut}
          >
            {messages.signOut}
          </button>
        </div>
      </aside>
    </>
  );
}
