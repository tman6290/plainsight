import type { RequestHandler } from "express";

// Logging rules (S5.6, CLAUDE.md): no IP address, no report text, no audio
// path. So the logger takes a fixed event name and a small set of typed
// fields, and the request log records the route pattern, never the URL.

export type LogFields = Record<string, string | number | boolean>;

export interface Logger {
  info(event: string, fields?: LogFields): void;
  error(event: string, fields?: LogFields): void;
}

export type LogSink = (line: string) => void;

export function createLogger(
  sink: LogSink = (line) => process.stdout.write(`${line}\n`),
): Logger {
  const write = (level: string, event: string, fields: LogFields = {}) => {
    sink(
      JSON.stringify({ t: new Date().toISOString(), level, event, ...fields }),
    );
  };
  return {
    info: (event, fields) => write("info", event, fields),
    error: (event, fields) => write("error", event, fields),
  };
}

export const silentLogger: Logger = {
  info: () => undefined,
  error: () => undefined,
};

/** One line per request: method, route pattern, status, duration. */
export function requestLog(logger: Logger): RequestHandler {
  return (req, res, next) => {
    const started = process.hrtime.bigint();
    res.on("finish", () => {
      const route: unknown = (req.route as { path?: unknown } | undefined)
        ?.path;
      logger.info("request", {
        method: req.method,
        route:
          typeof route === "string" ? `${req.baseUrl}${route}` : "unmatched",
        status: res.statusCode,
        ms: Number((process.hrtime.bigint() - started) / 1_000_000n),
      });
    });
    next();
  };
}
