import { useCallback, useEffect, useRef, useState } from "react";
import type { Queue, QueueItem } from "@plainsight/shared";
import { fetchQueue, queueUrl, type QueueFilters } from "./api.js";
import { ApiRequestError, isTransientStatus } from "./errors.js";

const POLL_MS = 5000;

export type Failure = "transient" | "rejected";

export interface FeedState {
  reports: readonly QueueItem[];
  total: number;
  /** Counts, filter values and the linking window, from the last answer. */
  queue: Queue | null;
  loaded: boolean;
  failure: Failure | null;
}

const INITIAL: FeedState = {
  reports: [],
  total: 0,
  queue: null,
  loaded: false,
  failure: null,
};

/** Keep the old object for an unchanged report so memoised rows skip rendering. */
function reuseUnchanged(
  previous: readonly QueueItem[],
  next: readonly QueueItem[],
): readonly QueueItem[] {
  const byId = new Map(previous.map((item) => [item.report_id, item]));
  return next.map((item) => {
    const old = byId.get(item.report_id);
    return old && JSON.stringify(old) === JSON.stringify(item) ? old : item;
  });
}

function classify(error: unknown): Failure {
  if (error instanceof ApiRequestError) {
    if (isTransientStatus(error.status)) return "transient";
    return "rejected";
  }
  return "transient";
}

/**
 * Polls the ranked queue every 5 seconds. Pauses while the tab is hidden. A
 * failed poll keeps the rows on screen.
 */
export function useReports(
  filters: QueueFilters,
  onUnauthorised: () => void,
): {
  state: FeedState;
  retry: () => void;
} {
  const [state, setState] = useState<FeedState>(INITIAL);
  const unauthorised = useRef(onUnauthorised);
  unauthorised.current = onUnauthorised;
  const current = useRef(filters);
  current.current = filters;
  const url = queueUrl(filters);
  const stopped = useRef(false);
  const controller = useRef<AbortController | null>(null);

  const load = useCallback(async (): Promise<void> => {
    if (controller.current !== null || stopped.current) return;
    if (document.visibilityState === "hidden") return;
    const own = new AbortController();
    controller.current = own;
    try {
      const list = await fetchQueue(current.current, own.signal);
      if (own.signal.aborted) return;
      setState((prev) => ({
        reports: reuseUnchanged(prev.reports, list.reports),
        total: list.total,
        queue: list,
        loaded: true,
        failure: null,
      }));
    } catch (error) {
      if (own.signal.aborted) return;
      if (error instanceof ApiRequestError && error.status === 401) {
        stopped.current = true;
        unauthorised.current();
        return;
      }
      const failure = classify(error);
      if (failure !== "transient") stopped.current = true;
      setState((prev) => ({ ...prev, failure }));
    } finally {
      if (controller.current === own) controller.current = null;
    }
  }, []);

  // `url` changes with the view or a filter: drop the request in flight and
  // ask again at once.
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
    };
  }, [load, url]);

  const retry = useCallback((): void => {
    stopped.current = false;
    setState((prev) => ({ ...prev, failure: null }));
    void load();
  }, [load]);

  return { state, retry };
}
