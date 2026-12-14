// Starts the model service from the repo's Python environment (eval/.venv).
// One script for PowerShell and bash: `npm run dev:ai`.
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const candidates = [
  join(root, "eval", ".venv", "Scripts", "python.exe"),
  join(root, "eval", ".venv", "bin", "python"),
];
const python = candidates.find((path) => existsSync(path));
if (!python) {
  console.error(
    "No Python environment at eval/.venv. See eval/bakeoff/README.md for the setup.",
  );
  process.exit(1);
}

const child = spawn(python, ["-m", "plainsight_ai"], {
  cwd: join(root, "services", "ai"),
  stdio: "inherit",
});
child.on("exit", (code) => process.exit(code ?? 0));
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => child.kill(signal));
}
