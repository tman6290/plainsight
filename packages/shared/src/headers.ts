// Security headers for the two front ends (docs/SECURITY.md, S5.2 and S7.1 to
// S7.3). The Vite dev and preview servers send them, and the web container's
// nginx configuration is rendered from the same function
// (deploy/web/render-nginx.mjs).
//
// Imported by vite.config.ts through "@plainsight/shared/headers". It stays out
// of the package index so no browser bundle carries it.

export interface FrontEndHeaderOptions {
  /** The observer app records audio. The dashboard never asks for the microphone. */
  microphone: boolean;
  /**
   * The Vite dev server injects styles with <style> tags and talks to the
   * browser over a WebSocket. Dev mode allows those two things and nothing
   * else. Scripts stay 'self' in both modes.
   */
  dev: boolean;
  /**
   * Adds Strict-Transport-Security. Only for a host that serves HTTPS: on
   * plain http://localhost a browser ignores the header.
   */
  hsts?: boolean;
}

export function contentSecurityPolicy({
  dev,
}: Pick<FrontEndHeaderOptions, "dev">): string {
  return [
    "default-src 'self'",
    "script-src 'self'",
    dev ? "style-src 'self' 'unsafe-inline'" : "style-src 'self'",
    "img-src 'self' blob:",
    "media-src 'self' blob:",
    "font-src 'self'",
    dev ? "connect-src 'self' ws: wss:" : "connect-src 'self'",
    "worker-src 'self'",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "frame-ancestors 'none'",
    "form-action 'self'",
  ].join("; ");
}

export function frontEndSecurityHeaders(
  options: FrontEndHeaderOptions,
): Record<string, string> {
  return {
    "Content-Security-Policy": contentSecurityPolicy(options),
    "Referrer-Policy": "no-referrer",
    "X-Content-Type-Options": "nosniff",
    "Cross-Origin-Opener-Policy": "same-origin",
    "Permissions-Policy": [
      options.microphone ? "microphone=(self)" : "microphone=()",
      "camera=()",
      "geolocation=()",
    ].join(", "),
    ...(options.hsts
      ? { "Strict-Transport-Security": "max-age=31536000; includeSubDomains" }
      : {}),
  };
}
