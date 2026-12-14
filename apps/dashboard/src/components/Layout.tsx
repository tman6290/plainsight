import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { APP_NAME } from "@plainsight/shared";
import { messages } from "../messages.js";
import { useSession } from "../session.js";
import { Sidebar, type NavProps } from "./Sidebar.js";

interface LayoutProps extends NavProps {
  /** Queue size for the sidebar badge; null hides it. */
  total: number | null;
  children: ReactNode;
}

/** The signed-in frame: flag band, top bar and drawer on a phone, sidebar on a desktop. */
export function Layout({ total, path, onNavigate, children }: LayoutProps) {
  const { session, signOut } = useSession();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuButton = useRef<HTMLButtonElement | null>(null);
  const closeButton = useRef<HTMLButtonElement | null>(null);
  const wasOpen = useRef(false);

  const closeMenu = useCallback(() => setMenuOpen(false), []);

  useEffect(() => {
    if (menuOpen) {
      closeButton.current?.focus();
      const onKey = (event: KeyboardEvent): void => {
        if (event.key === "Escape") setMenuOpen(false);
      };
      document.addEventListener("keydown", onKey);
      wasOpen.current = true;
      return () => document.removeEventListener("keydown", onKey);
    }
    if (wasOpen.current) {
      wasOpen.current = false;
      menuButton.current?.focus();
    }
    return undefined;
  }, [menuOpen]);

  return (
    <div className="shell">
      <div className="ps-band" aria-hidden="true" />
      <header className="topbar ps-weave">
        <button
          ref={menuButton}
          type="button"
          className="icon-btn"
          aria-label={messages.openMenu}
          aria-expanded={menuOpen}
          aria-controls="sidebar"
          onClick={() => setMenuOpen(true)}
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
            <path d="M4 6h16M4 12h16M4 18h16" />
          </svg>
        </button>
        <span className="brand__name">{APP_NAME}</span>
        {total !== null ? (
          <span className="count-badge count-badge--light">{total}</span>
        ) : (
          <span />
        )}
      </header>
      <div className="shell__body">
        <Sidebar
          open={menuOpen}
          total={total}
          path={path}
          username={session.coordinator.username}
          closeRef={closeButton}
          onClose={closeMenu}
          onNavigate={onNavigate}
          onSignOut={signOut}
        />
        <main className="content">{children}</main>
      </div>
    </div>
  );
}
