/** A failed request. `status` is null when no usable response came back. */
export class ApiRequestError extends Error {
  readonly status: number | null;
  readonly code: string | null;

  constructor(status: number | null, code: string | null) {
    super(code ?? `request failed (${status ?? "no response"})`);
    this.name = "ApiRequestError";
    this.status = status;
    this.code = code;
  }
}

/** Retry only failures that can pass by themselves: no response, 408, 429, 5xx. */
export function isTransientStatus(status: number | null): boolean {
  if (status === null) return true;
  return status === 408 || status === 429 || (status >= 500 && status <= 599);
}
