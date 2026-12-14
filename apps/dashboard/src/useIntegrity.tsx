import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { IntegrityStatus } from "@plainsight/shared";
import {
  createCheckpoint,
  fetchIntegrity,
  runIntegrityCheck,
  type CheckpointAnswer,
} from "./api.js";
import { ApiRequestError, isTransientStatus } from "./errors.js";
import { useSession } from "./session.js";

const POLL_MS = 60_000;
const NOW_MS = 30_000;

export type IntegrityFailure = "transient" | "rejected";

export interface IntegrityValue {
  /** Null until the first answer. A failed refetch leaves the last answer here. */
  status: IntegrityStatus | null;
  /** The status could not be loaded. Set only by a background or first load. */
  failure: IntegrityFailure | null;
  running: boolean;
  /** The last "Run check now" did not complete. */
  runFailed: boolean;
  reload: () => void;
  runCheck: () => void;
  /** Admin only. Resolves with the server's answer, or null when the call failed. */
  signCheckpoint: () => Promise<CheckpointAnswer | null>;
}

const IntegrityContext = createContext<IntegrityValue | null>(null);

export function useIntegrity(): IntegrityValue {
  const value = useContext(IntegrityContext);
  if (value === null) throw new Error("useIntegrity needs IntegrityProvider");
  return value;
}

function classify(error: unknown): IntegrityFailure {
  if (error instanceof ApiRequestError && !isTransientStatus(error.status)) {
    return "rejected";
  }
  return "transient";
}

/** Polls the integrity status every minute while a coordinator is signed in. Pauses while the tab is hidden. */
export function IntegrityProvider({ children }: { children: ReactNode }) {
  const { session, expire } = useSession();
  const csrf = session.csrf_token;
  const [status, setStatus] = useState<IntegrityStatus | null>(null);
  const [failure, setFailure] = useState<IntegrityFailure | null>(null);
  const [running, setRunning] = useState(false);
  const [runFailed, setRunFailed] = useState(false);
  const expireRef = useRef(expire);
  expireRef.current = expire;
  const inFlight = useRef(false);
  const stopped = useRef(false);
  const controller = useRef<AbortController | null>(null);

  const load = useCallback(async (): Promise<void> => {
    if (inFlight.current || stopped.current) return;
    if (document.visibilityState === "hidden") return;
    const own = new AbortController();
    controller.current = own;
    inFlight.current = true;
    try {
      const next = await fetchIntegrity(own.signal);
      setStatus(next);
      setFailure(null);
    } catch (error) {
      if (own.signal.aborted) return;
      if (error instanceof ApiRequestError && error.status === 401) {
        stopped.current = true;
        expireRef.current();
        return;
      }
      const kind = classify(error);
      if (kind === "rejected") stopped.current = true;
      setFailure(kind);
    } finally {
      if (controller.current === own) inFlight.current = false;
    }
  }, []);

  useEffect(() => {
    stopped.current = false;
    void load();
    const timer = window.setInterval(() => void load(), POLL_MS);
    const onVisible = (): void => {
      if (document.visibilityState === "visible") void load();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
      controller.current?.abort();
      controller.current = null;
      inFlight.current = false;
    };
  }, [load]);

  const reload = useCallback((): void => {
    stopped.current = false;
    setFailure(null);
    void load();
  }, [load]);

  const runCheck = useCallback((): void => {
    if (running) return;
    setRunning(true);
    setRunFailed(false);
    runIntegrityCheck(csrf).then(
      (next) => {
        setStatus(next);
        setFailure(null);
        setRunning(false);
      },
      (error: unknown) => {
        setRunning(false);
        if (error instanceof ApiRequestError && error.status === 401) {
          expireRef.current();
          return;
        }
        setRunFailed(true);
      },
    );
  }, [csrf, running]);

  const signCheckpoint =
    useCallback(async (): Promise<CheckpointAnswer | null> => {
      try {
        const answer = await createCheckpoint(csrf);
        stopped.current = false;
        void load();
        return answer;
      } catch (error) {
        if (error instanceof ApiRequestError && error.status === 401) {
          expireRef.current();
        }
        return null;
      }
    }, [csrf, load]);

  const value = useMemo<IntegrityValue>(
    () => ({
      status,
      failure,
      running,
      runFailed,
      reload,
      runCheck,
      signCheckpoint,
    }),
    [status, failure, running, runFailed, reload, runCheck, signCheckpoint],
  );

  return (
    <IntegrityContext.Provider value={value}>
      {children}
    </IntegrityContext.Provider>
  );
}

/** The current time, refreshed every 30 seconds so "checked 2 minutes ago" stays true. */
export function useNow(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), NOW_MS);
    return () => window.clearInterval(timer);
  }, []);
  return now;
}
