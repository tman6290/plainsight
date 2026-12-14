import { useCallback, useEffect, useMemo, useState } from "react";
import type { SessionInfo } from "@plainsight/shared";
import { fetchSession, signOut as requestSignOut } from "./api.js";
import { SignIn, type SignInNotice } from "./components/SignIn.js";
import { ApiRequestError } from "./errors.js";
import { IntegrityPage } from "./IntegrityPage.js";
import { InvitesPage, type NewInvite } from "./InvitesPage.js";
import { messages } from "./messages.js";
import { QueuePage } from "./QueuePage.js";
import { ReviewPage } from "./ReviewPage.js";
import { SessionContext, type SessionValue } from "./session.js";
import { IntegrityProvider } from "./useIntegrity.js";

type Auth =
  | { kind: "checking" }
  | { kind: "out"; notice: SignInNotice | null }
  | { kind: "in"; session: SessionInfo };

const REVIEW_PATH =
  /^\/review\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/;

/** Four pages, told apart by the path. Anything unknown shows the queue. */
function pageFor(pathname: string): string {
  const clean = pathname.replace(/\/+$/, "");
  if (clean === "/invites") return "/invites";
  if (clean === "/integrity") return "/integrity";
  if (REVIEW_PATH.test(clean)) return clean;
  return "/";
}

function SignedIn({
  session,
  onExpire,
  onSignOut,
}: {
  session: SessionInfo;
  onExpire: () => void;
  onSignOut: () => void;
}) {
  const [path, setPath] = useState(() => pageFor(window.location.pathname));
  // New invite codes live here, in memory, so they survive a move between pages
  // and vanish on reload or sign-out. Never in web storage.
  const [invites, setInvites] = useState<readonly NewInvite[]>([]);

  useEffect(() => {
    const onPop = (): void => setPath(pageFor(window.location.pathname));
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  const navigate = useCallback((target: string): void => {
    const next = pageFor(target);
    if (window.location.pathname !== next) {
      window.history.pushState(null, "", next);
    }
    setPath(next);
    window.scrollTo(0, 0);
  }, []);

  const reviewId = REVIEW_PATH.exec(path)?.[1] ?? null;

  const value = useMemo<SessionValue>(
    () => ({ session, expire: onExpire, signOut: onSignOut }),
    [session, onExpire, onSignOut],
  );

  const addInvites = useCallback((batch: readonly NewInvite[]): void => {
    setInvites((prev) => [...batch, ...prev]);
  }, []);

  return (
    <SessionContext.Provider value={value}>
      <IntegrityProvider>
        {path === "/invites" ? (
          <InvitesPage
            path={path}
            onNavigate={navigate}
            invites={invites}
            onInvites={addInvites}
          />
        ) : path === "/integrity" ? (
          <IntegrityPage path={path} onNavigate={navigate} />
        ) : reviewId !== null ? (
          <ReviewPage
            key={reviewId}
            reportId={reviewId}
            path="/"
            onNavigate={navigate}
          />
        ) : (
          <QueuePage path={path} onNavigate={navigate} />
        )}
      </IntegrityProvider>
    </SessionContext.Provider>
  );
}

export function App() {
  const [auth, setAuth] = useState<Auth>({ kind: "checking" });

  useEffect(() => {
    const own = new AbortController();
    fetchSession(own.signal).then(
      (session) => {
        if (!own.signal.aborted) setAuth({ kind: "in", session });
      },
      (error: unknown) => {
        if (own.signal.aborted) return;
        const offline =
          error instanceof ApiRequestError && error.status === null;
        setAuth({ kind: "out", notice: offline ? "offline" : null });
      },
    );
    return () => own.abort();
  }, []);

  const expire = useCallback((): void => {
    setAuth({ kind: "out", notice: "expired" });
  }, []);

  const signedIn = auth.kind === "in" ? auth.session : null;
  const signOut = useCallback((): void => {
    const csrf = signedIn?.csrf_token;
    setAuth({ kind: "out", notice: null });
    if (csrf !== undefined) void requestSignOut(csrf).catch(() => undefined);
  }, [signedIn]);

  if (auth.kind === "checking") {
    return (
      <p className="boot" role="status">
        {messages.checkingSession}
      </p>
    );
  }
  if (auth.kind === "out") {
    return (
      <SignIn
        notice={auth.notice}
        onSignedIn={(session) => setAuth({ kind: "in", session })}
      />
    );
  }
  return (
    <SignedIn session={auth.session} onExpire={expire} onSignOut={signOut} />
  );
}
