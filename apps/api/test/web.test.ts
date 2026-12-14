import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  contentSecurityPolicy,
  frontEndSecurityHeaders,
} from "@plainsight/shared/headers";

const root = resolve(fileURLToPath(new URL("../../../", import.meta.url)));

describe("front-end security headers", () => {
  it("keeps scripts and styles to the app's own origin in production (S7.1)", () => {
    const policy = contentSecurityPolicy({ dev: false });
    expect(policy).toContain("default-src 'self'");
    expect(policy).toContain("script-src 'self'");
    expect(policy).toContain("style-src 'self'");
    expect(policy).toContain("object-src 'none'");
    expect(policy).toContain("frame-ancestors 'none'");
    expect(policy).not.toContain("unsafe");
  });

  it("allows the microphone on the observer app only, and never camera or position (S5.2)", () => {
    const observer = frontEndSecurityHeaders({ microphone: true, dev: false });
    const dashboard = frontEndSecurityHeaders({
      microphone: false,
      dev: false,
    });
    expect(observer["Permissions-Policy"]).toBe(
      "microphone=(self), camera=(), geolocation=()",
    );
    expect(dashboard["Permissions-Policy"]).toBe(
      "microphone=(), camera=(), geolocation=()",
    );
    expect(observer["Referrer-Policy"]).toBe("no-referrer");
  });

  it("adds Strict-Transport-Security only when asked (S7.3)", () => {
    const plain = frontEndSecurityHeaders({ microphone: true, dev: false });
    const hosted = frontEndSecurityHeaders({
      microphone: true,
      dev: false,
      hsts: true,
    });
    expect(plain["Strict-Transport-Security"]).toBeUndefined();
    expect(hosted["Strict-Transport-Security"]).toMatch(/^max-age=\d{8}/);
  });
});

describe("the web container's nginx configuration", () => {
  const render = (hsts: boolean): string => {
    const dir = mkdtempSync(join(tmpdir(), "plainsight-nginx-"));
    try {
      const out = join(dir, "nginx.conf");
      execFileSync(
        process.execPath,
        [join(root, "deploy", "web", "render-nginx.mjs"), out],
        { env: { ...process.env, PLAINSIGHT_HSTS: hsts ? "true" : "false" } },
      );
      return readFileSync(out, "utf8");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  };

  it("sends the same headers as the Vite servers, per app", () => {
    const conf = render(false);
    const observer = frontEndSecurityHeaders({ microphone: true, dev: false });
    const dashboard = frontEndSecurityHeaders({
      microphone: false,
      dev: false,
    });
    for (const headers of [observer, dashboard]) {
      for (const [name, value] of Object.entries(headers)) {
        expect(conf).toContain(`add_header ${name} "${value}" always;`);
      }
    }
    expect(conf).not.toContain("Strict-Transport-Security");
    expect(render(true)).toContain("Strict-Transport-Security");
  });

  it("logs no client address and passes none to the API (S3.5, S5.6)", () => {
    const conf = render(false);
    expect(conf).toContain("access_log off;");
    expect(conf).toContain("error_log /dev/stderr crit;");
    expect(conf).not.toMatch(/proxy_set_header\s+X-Forwarded-For/);
    expect(conf).not.toMatch(/proxy_set_header\s+X-Real-IP/);
    expect(conf).not.toContain("$remote_addr;");
  });

  it("limits sign-in, enrolment and uploads per client address (S1.7, S2.3, S3.5)", () => {
    const conf = render(false);
    expect(conf).toContain('"POST:/v1/session" $binary_remote_addr;');
    expect(conf).toContain('"POST:/v1/devices" $binary_remote_addr;');
    expect(conf).toContain('"POST:/v1/reports" $binary_remote_addr;');
    expect(conf).toContain("limit_req_status 429;");
    expect(conf).toContain("client_max_body_size 6m;");
  });
});
