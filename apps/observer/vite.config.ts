import { defineConfig, loadEnv } from "vite";
import { frontEndSecurityHeaders } from "@plainsight/shared/headers";

// No React plugin on purpose: its fast-refresh preamble is an inline script,
// which the Content Security Policy forbids (S7.1). Vite compiles JSX itself
// and reloads the page on a change.

export default defineConfig(({ mode }) => {
  // The repo's .env, read for the dev server only. Nothing from it reaches the bundle.
  const env = loadEnv(mode, "../..", "");
  const api = `http://127.0.0.1:${env.API_PORT || "4000"}`;
  // An HTTPS tunnel host for phone testing, for example abc.trycloudflare.com.
  const allowedHosts = (env.DEV_ALLOWED_HOSTS ?? "")
    .split(",")
    .map((host) => host.trim())
    .filter((host) => host.length > 0);
  // One origin for the app and the API, so the phone needs a single address.
  const proxy = { "/v1": { target: api, changeOrigin: false } };

  return {
    server: {
      port: 5173,
      strictPort: true,
      allowedHosts,
      proxy,
      headers: frontEndSecurityHeaders({ microphone: true, dev: true }),
    },
    preview: {
      port: 5173,
      strictPort: true,
      // The production build through the tunnel: the service worker and the
      // offline tests need it.
      allowedHosts,
      proxy,
      headers: frontEndSecurityHeaders({ microphone: true, dev: false }),
    },
    build: {
      target: "es2022",
      sourcemap: false,
    },
  };
});
