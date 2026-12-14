import type { ErrorRequestHandler, RequestHandler } from "express";
import multer from "multer";
import type { Logger } from "../log.js";

/** An error the client may see. The house format: {"error": {"code", "message"}}. */
export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "HttpError";
  }
}

export const notFoundHandler: RequestHandler = (_req, _res, next) => {
  next(new HttpError(404, "not_found", "No such route."));
};

function fromKnownError(error: unknown): HttpError | null {
  if (error instanceof HttpError) return error;
  if (error instanceof multer.MulterError) {
    if (error.code === "LIMIT_FILE_SIZE") {
      return new HttpError(
        413,
        "audio_too_large",
        "The audio file is larger than 5 MB.",
      );
    }
    if (error.code === "LIMIT_FIELD_VALUE") {
      return new HttpError(
        413,
        "payload_too_large",
        "The payload field is larger than 64 KB.",
      );
    }
    return new HttpError(
      400,
      "invalid_request",
      "The upload form has an unexpected part.",
    );
  }
  if (typeof error === "object" && error !== null && "type" in error) {
    const type = (error as { type?: unknown }).type;
    if (type === "entity.too.large") {
      return new HttpError(
        413,
        "payload_too_large",
        "The request body is too large.",
      );
    }
    if (type === "entity.parse.failed") {
      return new HttpError(
        400,
        "invalid_json",
        "The request body is not valid JSON.",
      );
    }
  }
  return null;
}

/**
 * Last handler. Sends the house format and leaks no stack trace, SQL or file
 * path (S3.7). The log gets the error's class and code only: an error message
 * can quote report text or a path (S5.6).
 */
export function errorHandler(logger: Logger): ErrorRequestHandler {
  return (error, _req, res, next) => {
    if (res.headersSent) {
      next(error);
      return;
    }
    const known = fromKnownError(error);
    if (known) {
      res
        .status(known.status)
        .json({ error: { code: known.code, message: known.message } });
      return;
    }
    const name = error instanceof Error ? error.name : typeof error;
    const code =
      typeof error === "object" && error !== null && "code" in error
        ? String((error as { code?: unknown }).code)
        : undefined;
    logger.error("unhandled_error", { name, ...(code ? { code } : {}) });
    res.status(500).json({
      error: { code: "internal_error", message: "Something went wrong." },
    });
  };
}
