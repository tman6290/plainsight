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
  const render = (hsts: boolean, trustedProxy = ""): string => {
    const dir = mkdtempSync(join(tmpdir(), "plainsight-nginx-"));
    try {
      const out = join(dir, "nginx.conf");
      execFileSync(
        process.execPath,
        [join(root, "deploy", "web", "render-nginx.mjs"), out],
        {
          env: {
            ...process.env,
            PLAINSIGHT_HSTS: hsts ? "true" : "false",
            PLAINSIGHT_TRUSTED_PROXY: trustedProxy,
          },
          stdio: ["ignore", "pipe", "pipe"],
        },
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
    // Each forwarding header is cleared, never filled, for both apps.
    for (const name of ["X-Forwarded-For", "X-Real-IP", "Forwarded"]) {
      const lines =
        conf.match(new RegExp(`proxy_set_header\\s+${name}\\s+[^;]*;`, "g")) ??
        [];
      expect(lines).toHaveLength(2);
      for (const line of lines) expect(line).toMatch(/""\s*;$/);
    }
    expect(conf).not.toContain("$remote_addr;");
    expect(conf).not.toContain("$proxy_add_x_forwarded_for");
  });

  it("trusts no proxy unless one is named, and then only that one", () => {
    expect(render(false)).not.toContain("set_real_ip_from");
    const behindProxy = render(true, "172.31.250.1");
    expect(behindProxy).toContain("set_real_ip_from 172.31.250.1;");
    expect(behindProxy).toContain("real_ip_header X-Forwarded-For;");
    expect(behindProxy).toContain("real_ip_recursive off;");
    // The API still learns nothing: the cleared headers stay.
    expect(behindProxy).toMatch(/proxy_set_header\s+X-Forwarded-For\s+"";/);
  });

  it("refuses a trusted proxy that is not one IPv4 address or range", () => {
    for (const bad of ["0.0.0.0/0", "999.1.1.1", "1.2.3.4; evil", "any"]) {
      expect(() => render(false, bad)).toThrow();
    }
  });

  it("limits sign-in, enrolment and uploads per client address (S1.7, S2.3, S3.5)", () => {
    const conf = render(false);
    // Each pattern as nginx reads it. Express also answers "/v1/session/" and
    // "/V1/Session", which an exact match let past the limit (final audit).
    const limited = (variable: string, request: string): boolean => {
      const block = conf.split(`$request_method:$uri $${variable} {`)[1] ?? "";
      const patterns = [
        ...(block.split("}")[0] ?? "").matchAll(
          /"~\*([^"]+)" \$binary_remote_addr;/g,
        ),
      ];
      expect(patterns).toHaveLength(1);
      return new RegExp(patterns[0]?.[1] ?? "", "i").test(request);
    };
    for (const path of ["/v1/session", "/v1/devices"]) {
      for (const form of [path, `${path}/`, path.toUpperCase()]) {
        expect(limited("sign_in_key", `POST:${form}`)).toBe(true);
      }
      expect(limited("sign_in_key", `GET:${path}`)).toBe(false);
    }
    expect(limited("sign_in_key", "POST:/v1/devices/abc/revoke")).toBe(false);
    for (const form of ["/v1/reports", "/v1/reports/", "/V1/Reports"]) {
      expect(limited("upload_key", `POST:${form}`)).toBe(true);
    }
    expect(limited("upload_key", "POST:/v1/reports/status")).toBe(false);
    expect(conf).toContain("limit_req_status 429;");
    expect(conf).toContain("client_max_body_size 6m;");
  });
});
