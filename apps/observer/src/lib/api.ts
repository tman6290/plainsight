import {
  apiErrorSchema,
  enrolResponseSchema,
  pollingUnitListSchema,
  type EnrolResponse,
  type PollingUnitList,
} from "@plainsight/shared";

// Talks to the network, beside the queue's sender in queue.ts (which the
// service worker shares). Same-origin requests to /v1: the dev server (and
// later the web server) proxies them to the API.

export class ApiError extends Error {
  constructor(
    /** HTTP status, or 0 when no response arrived. */
    readonly status: number,
    /** The API's error code, or "network" / "bad_response". */
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "ApiError";
  }

  /** Worth trying again later: no response, a timeout, a busy or failing server. */
  get transient(): boolean {
    return (
      this.status === 0 ||
      this.status === 408 ||
      this.status === 429 ||
      this.status >= 500
    );
  }
}

async function request(input: string, init?: RequestInit): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(input, {
      ...init,
      credentials: "omit",
      referrerPolicy: "no-referrer",
    });
  } catch {
    throw new ApiError(0, "network", "No connection to the server.");
  }
  if (response.ok || response.status === 304) return response;
  let code = "bad_response";
  let message = `The server answered ${response.status}.`;
  try {
    const body = apiErrorSchema.parse(await response.json());
    code = body.error.code;
    message = body.error.message;
  } catch {
    // Not the house error format, for example a proxy error page.
  }
  throw new ApiError(response.status, code, message);
}

export type PollingUnitsResult =
  | { changed: true; list: PollingUnitList; etag: string | null }
  | { changed: false };

export async function fetchPollingUnits(
  etag: string | null,
): Promise<PollingUnitsResult> {
  const response = await request("/v1/polling-units", {
    headers: etag ? { "If-None-Match": etag } : {},
  });
  if (response.status === 304) return { changed: false };
  const parsed = pollingUnitListSchema.safeParse(await response.json());
  if (!parsed.success) {
    throw new ApiError(
      response.status,
      "bad_response",
      "The polling unit list did not load.",
    );
  }
  return {
    changed: true,
    list: parsed.data,
    etag: response.headers.get("ETag"),
  };
}

/** Enrols this phone's public key with a single-use invite code. */
export async function enrolDevice(
  inviteCode: string,
  publicKey: string,
): Promise<EnrolResponse> {
  const response = await request("/v1/devices", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ invite_code: inviteCode, public_key: publicKey }),
  });
  const parsed = enrolResponseSchema.safeParse(await response.json());
  if (!parsed.success) {
    throw new ApiError(
      response.status,
      "bad_response",
      "The server's answer was not understood.",
    );
  }
  return parsed.data;
}
