import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

// Second build step: the service worker, as one self-contained file at
// /sw.js. It runs after the app's build (see the build script) and lists the
// files that build produced, so the worker can precache them. A change to any
// of them changes the worker's version, which starts the update flow.

const dist = fileURLToPath(new URL("./dist", import.meta.url));

function listFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? listFiles(path) : [path];
  });
}

const files = listFiles(dist)
  .map((path) => ({
    url: `/${relative(dist, path).replaceAll("\\", "/")}`,
    path,
  }))
  .filter(({ url }) => url !== "/sw.js")
  .sort((a, b) => (a.url < b.url ? -1 : 1));

const version = createHash("sha256");
for (const file of files) {
  version.update(file.url);
  version.update(readFileSync(file.path));
}

export default defineConfig({
  publicDir: false,
  define: {
    __PS_SW_VERSION__: JSON.stringify(version.digest("hex").slice(0, 16)),
    __PS_PRECACHE__: JSON.stringify(files.map((file) => file.url)),
  },
  build: {
    target: "es2022",
    sourcemap: false,
    emptyOutDir: false,
    outDir: "dist",
    lib: {
      entry: fileURLToPath(new URL("./src/sw.ts", import.meta.url)),
      formats: ["iife"],
      name: "plainsightServiceWorker",
      fileName: () => "sw.js",
    },
  },
});
