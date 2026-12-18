import {
  CSRF_HEADER,
  apiErrorSchema,
  deviceListSchema,
  deviceSchema,
  integrityStatusSchema,
  newInvitesSchema,
  queueSchema,
  reportDetailSchema,
  reviewAnswerSchema,
  sessionSchema,
  signedCheckpointSchema,
  type DeviceInfo,
  type IntegrityStatus,
  type NewInvites,
  type Queue,
  type ReportDetail,
  type Review,
  type ReviewRequest,
  type SessionInfo,
  type SignedCheckpoint,
} from "@plainsight/shared";
import { ApiRequestError } from "./errors.js";

/** The queue shows the first hundred of a view. Filters narrow it. */
export const QUEUE_PAGE_SIZE = 100;

export interface QueueFilters {
  view: "waiting" | "manual" | "reviewed";
  state: string;
  lga: string;
  category: string;
  status: string;
  language: string;
}

export function queueUrl(filters: QueueFilters): string {
  const query = new URLSearchParams({
    page: "1",
    page_size: String(QUEUE_PAGE_SIZE),
    view: filters.view,
  });
  for (const key of ["state", "lga", "category", "status", "language"] as const)
    if (filters[key] !== "") query.set(key, filters[key]);
  return `/v1/reports?${query.toString()}`;
}

export function audioUrl(reportId: string): string {
  return `/v1/reports/${encodeURIComponent(reportId)}/audio`;
}

async function errorCode(response: Response): Promise<string | null> {
  try {
    const parsed = apiErrorSchema.safeParse(await response.json());
    return parsed.success ? parsed.data.error.code : null;
  } catch {
    return null;
  }
}

interface Parser<T> {
  safeParse(value: unknown): { success: true; data: T } | { success: false };
}

interface CallOptions {
  method?: "GET" | "POST" | "DELETE";
  csrf?: string;
  body?: unknown;
  signal?: AbortSignal | undefined;
}

/** One same-origin call. Throws ApiRequestError on any failure, including a body the schema rejects. */
async function call(
  path: string,
  { method = "GET", csrf, body, signal }: CallOptions = {},
): Promise<Response> {
  const headers: Record<string, string> = { Accept: "application/json" };
  if (csrf !== undefined) headers[CSRF_HEADER] = csrf;
  if (body !== undefined) headers["Content-Type"] = "application/json";
  let response: Response;
  try {
    const init: RequestInit = {
      method,
      cache: "no-store",
      credentials: "same-origin",
      headers,
    };
    if (signal !== undefined) init.signal = signal;
    if (body !== undefined) init.body = JSON.stringify(body);
    response = await fetch(path, init);
  } catch {
    throw new ApiRequestError(null, null);
  }
  if (!response.ok) {
    throw new ApiRequestError(response.status, await errorCode(response));
  }
  return response;
}

async function callParsed<T>(
  path: string,
  parser: Parser<T>,
  options: CallOptions = {},
): Promise<T> {
  const response = await call(path, options);
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new ApiRequestError(null, "invalid_response");
  }
  const parsed = parser.safeParse(body);
  if (!parsed.success) throw new ApiRequestError(null, "invalid_response");
  return parsed.data;
}

/** The ranked queue for one view. Throws ApiRequestError on any failure. */
export function fetchQueue(
  filters: QueueFilters,
  signal: AbortSignal,
): Promise<Queue> {
  return callParsed(queueUrl(filters), queueSchema, { signal });
}

export function fetchReport(
  reportId: string,
  signal?: AbortSignal,
): Promise<ReportDetail> {
  return callParsed(
    `/v1/reports/${encodeURIComponent(reportId)}`,
    reportDetailSchema,
    { signal },
  );
}

export async function postReview(
  csrf: string,
  reportId: string,
  body: ReviewRequest,
): Promise<Review> {
  const answer = await callParsed(
    `/v1/reports/${encodeURIComponent(reportId)}/reviews`,
    reviewAnswerSchema,
    { method: "POST", csrf, body },
  );
  return answer.review;
}

export interface ExportDownload {
  blob: Blob;
  fileName: string;
  count: number;
}

/** Asks for an export and returns the file. Each call writes an audit entry. */
export async function createExport(
  csrf: string,
  format: "csv" | "json",
  masked: boolean,
): Promise<ExportDownload> {
  const response = await call("/v1/exports", {
    method: "POST",
    csrf,
    body: { format, masked },
  });
  const named = /filename="?([A-Za-z0-9._-]+)"?/.exec(
    response.headers.get("Content-Disposition") ?? "",
  );
  return {
    blob: await response.blob(),
    fileName: named?.[1] ?? `plainsight-reviewed.${format}`,
    count: Number(response.headers.get("X-Export-Count") ?? 0),
  };
}

export function fetchSession(signal?: AbortSignal): Promise<SessionInfo> {
  return callParsed("/v1/session", sessionSchema, { signal });
}

export function signIn(
  username: string,
  password: string,
): Promise<SessionInfo> {
  return callParsed("/v1/session", sessionSchema, {
    method: "POST",
    body: { username, password },
  });
}

export async function signOut(csrf: string): Promise<void> {
  await call("/v1/session", { method: "DELETE", csrf });
}

export function createInvites(
  csrf: string,
  count: number,
): Promise<NewInvites> {
  return callParsed("/v1/invites", newInvitesSchema, {
    method: "POST",
    csrf,
    body: { count },
  });
}

export async function fetchDevices(signal: AbortSignal): Promise<{
  devices: readonly DeviceInfo[];
  inviteTtlHours: number;
}> {
  const list = await callParsed("/v1/devices", deviceListSchema, { signal });
  return { devices: list.devices, inviteTtlHours: list.invite_ttl_hours };
}

/** The revoke route answers {device}. Unwrap it and check the device with the shared schema. */
const revokedSchema: Parser<{ device: DeviceInfo }> = {
  safeParse(value) {
    if (typeof value !== "object" || value === null || !("device" in value)) {
      return { success: false };
    }
    const parsed = deviceSchema.safeParse(value.device);
    return parsed.success
      ? { success: true, data: { device: parsed.data } }
      : { success: false };
  },
};

export async function revokeDevice(
  csrf: string,
  deviceId: string,
): Promise<DeviceInfo> {
  const result = await callParsed(
    `/v1/devices/${encodeURIComponent(deviceId)}/revoke`,
    revokedSchema,
    { method: "POST", csrf },
  );
  return result.device;
}

export function fetchIntegrity(signal?: AbortSignal): Promise<IntegrityStatus> {
  return callParsed("/v1/integrity", integrityStatusSchema, { signal });
}

export function runIntegrityCheck(csrf: string): Promise<IntegrityStatus> {
  return callParsed("/v1/integrity/check", integrityStatusSchema, {
    method: "POST",
    csrf,
  });
}

export interface CheckpointAnswer {
  created: boolean;
  checkpoint: SignedCheckpoint | null;
}

const checkpointAnswerSchema: Parser<CheckpointAnswer> = {
  safeParse(value) {
    if (
      typeof value !== "object" ||
      value === null ||
      !("created" in value) ||
      typeof value.created !== "boolean" ||
      !("checkpoint" in value)
    ) {
      return { success: false };
    }
    if (value.checkpoint === null) {
      return {
        success: true,
        data: { created: value.created, checkpoint: null },
      };
    }
    const parsed = signedCheckpointSchema.safeParse(value.checkpoint);
    return parsed.success
      ? {
          success: true,
          data: { created: value.created, checkpoint: parsed.data },
        }
      : { success: false };
  },
};

/** Admin only. Signs a checkpoint when the log has grown since the last one. */
export function createCheckpoint(csrf: string): Promise<CheckpointAnswer> {
  return callParsed("/v1/checkpoints", checkpointAnswerSchema, {
    method: "POST",
    csrf,
  });
}
