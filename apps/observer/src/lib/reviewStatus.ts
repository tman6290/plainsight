import { useSyncExternalStore } from "react";
import {
  apiErrorSchema,
  canonicalJson,
  deviceStatusListSchema,
  REPORT_STATUS_PATH,
  SIGNED_REQUEST_HEADERS,
  signedRequestBody,
  toBase64Url,
  type DeviceReportStatus,
} from "@plainsight/shared";
import type { Device } from "./device.js";
import { browserStore, readJson, type KeyValueStore } from "./storage.js";

// What happened to this phone's reports after they reached the server
// (prompt 06, S3.9, S3.10). The phone asks with a request signed by its device
// key, and the server answers for this device only: a report id, a status and,
// for a rejection, a reason code. No text ever comes back.
//
// The phone keeps those three fields in localStorage, beside the status it
// already keeps (S5.3): a seized phone shows outcomes, not what was reported.

export type ReviewStatus = DeviceReportStatus["status"];

export interface StatusMap {
  readonly [reportId: string]: DeviceReportStatus;
}

const KEY = "ps.review.v1";

export interface StatusDeps {
  store: KeyValueStore;
  fetch: typeof globalThis.fetch;
  now: () => Date;
  /** 16 random bytes. */
  random: () => Uint8Array;
}

const browserDeps: StatusDeps = {
  store: browserStore,
  fetch: (...args) => globalThis.fetch(...args),
  now: () => new Date(),
  random: () => crypto.getRandomValues(new Uint8Array(16)),
};

function readMap(store: KeyValueStore): StatusMap {
  const parsed = deviceStatusListSchema.safeParse({
    reports: readJson(store, KEY) ?? [],
  });
  if (!parsed.success) return {};
  return Object.fromEntries(
    parsed.data.reports.map((item) => [item.report_id, item]),
  );
}

let current: StatusMap | null = null;
const listeners = new Set<() => void>();

function publish(next: StatusMap): void {
  current = next;
  listeners.forEach((listener) => listener());
}

/** The four headers of a signed status request (signed request v1). */
export async function signedStatusHeaders(
  device: Device,
  deps: Pick<StatusDeps, "now" | "random">,
): Promise<Record<string, string>> {
  const timestamp = deps.now().toISOString();
  const nonce = toBase64Url(deps.random());
  const signature = await device.sign(
    canonicalJson(
      signedRequestBody(REPORT_STATUS_PATH, device.device_id, timestamp, nonce),
    ),
  );
  return {
    [SIGNED_REQUEST_HEADERS.device]: device.device_id,
    [SIGNED_REQUEST_HEADERS.timestamp]: timestamp,
    [SIGNED_REQUEST_HEADERS.nonce]: nonce,
    [SIGNED_REQUEST_HEADERS.signature]: signature,
  };
}

export type SyncOutcome =
  | { kind: "ok"; count: number }
  /** No network, a server fault or a refusal: the last known status stays. */
  | { kind: "failed"; code: string };

/**
 * Asks the server for the status of this phone's reports and keeps the
 * answer. Never throws. A failure leaves the last known status on screen.
 */
export async function syncReviewStatus(
  device: Device,
  deps: StatusDeps = browserDeps,
): Promise<SyncOutcome> {
  let response: Response;
  try {
    response = await deps.fetch(REPORT_STATUS_PATH, {
      method: "GET",
      cache: "no-store",
      credentials: "omit",
      referrerPolicy: "no-referrer",
      headers: await signedStatusHeaders(device, deps),
    });
  } catch {
    return { kind: "failed", code: "network" };
  }
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    return { kind: "failed", code: "bad_response" };
  }
  if (!response.ok) {
    const error = apiErrorSchema.safeParse(body);
    return {
      kind: "failed",
      code: error.success ? error.data.error.code : "bad_response",
    };
  }
  const parsed = deviceStatusListSchema.safeParse(body);
  if (!parsed.success) return { kind: "failed", code: "bad_response" };
  deps.store.set(KEY, JSON.stringify(parsed.data.reports));
  publish(
    Object.fromEntries(
      parsed.data.reports.map((item) => [item.report_id, item]),
    ),
  );
  return { kind: "ok", count: parsed.data.reports.length };
}

/** The last known review status of each report, by report id. */
export function useReviewStatuses(): StatusMap {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => (current ??= readMap(browserStore)),
  );
}

/** For tests: forget what is held in memory. */
export function resetReviewStatusForTests(): void {
  current = null;
}
