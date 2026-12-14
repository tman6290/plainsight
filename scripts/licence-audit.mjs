// Licence audit (prompt 08, step 4).  npm run licence:audit
//
// Lists each npm package (from package-lock.json), each Python package (from
// scripts/licences-python.json), and each model, dataset, font and tool (from
// scripts/licence-manifest.json), with its licence. Writes
// docs/THIRD_PARTY_LICENCES.md and exits 1 when a licence is missing or
// outside the permissive list and no written exception covers it.
//
//   node scripts/licence-audit.mjs           write the document, then judge
//   node scripts/licence-audit.mjs --check   also fail if the document on disk is stale
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const read = (path) => readFileSync(join(root, path), "utf8");
const manifest = JSON.parse(read("scripts/licence-manifest.json"));
const allowed = new Set(manifest.allowed);

// Names that package metadata uses for a licence on the list.
const ALIASES = new Map(
  Object.entries({
    "Apache Software License": "Apache-2.0",
    "Apache 2.0 License": "Apache-2.0",
    "Apache License 2.0": "Apache-2.0",
    "MIT License": "MIT",
    "BSD License": "BSD-3-Clause",
    "ISC License (ISCL)": "ISC",
    "Mozilla Public License 2.0 (MPL 2.0)": "MPL-2.0",
    "Python Software Foundation License": "PSF-2.0",
    // Boost Software License: permissive, inside PyTorch's bundled parts.
    "BSL-1.0": "MIT",
  }),
);

/** True when an SPDX-like expression is satisfied by the permissive list. */
export function permissive(expression) {
  if (!expression || expression === "UNKNOWN") return false;
  const term = (text) => {
    if (ALIASES.has(text.trim())) return allowed.has(ALIASES.get(text.trim()));
    const name = text
      .replace(/[()]/g, "")
      .replace(/\s+WITH\s+\S+/i, "")
      .trim();
    return allowed.has(ALIASES.get(name) ?? name);
  };
  // "A OR B" passes when one side does. "A AND B" needs both.
  return expression
    .split(/\s+OR\s+/i)
    .some((alternative) => alternative.split(/\s+AND\s+/i).every(term));
}

const problems = [];
const noted = [];
/** npm exceptions, grouped: one line for a package and its platform builds. */
const npmNoted = new Map();

// --- npm -------------------------------------------------------------------
const lock = JSON.parse(read("package-lock.json"));
const npm = new Map();
for (const [path, entry] of Object.entries(lock.packages)) {
  if (!path.includes("node_modules/") || entry.link) continue;
  const name = path.split("node_modules/").pop();
  if (name.startsWith("@plainsight/")) continue;
  const key = `${name}@${entry.version}`;
  const exception = Object.entries(manifest.npmExceptions).find(
    ([prefix]) => name === prefix || name.startsWith(`${prefix}-`),
  );
  const licence = entry.license ?? exception?.[1].licence ?? "UNKNOWN";
  npm.set(key, {
    name,
    version: entry.version,
    licence,
    dev: entry.dev === true,
  });
  if (exception && (!entry.license || !permissive(entry.license))) {
    const group = npmNoted.get(exception[0]) ?? [];
    group.push(key);
    npmNoted.set(exception[0], group);
  } else if (!permissive(licence)) {
    problems.push(`npm ${key}: licence "${licence}"`);
  }
}

for (const [prefix, keys] of npmNoted) {
  const { licence, reason } = manifest.npmExceptions[prefix];
  const which =
    keys.length === 1
      ? `\`${keys[0]}\``
      : `\`${prefix}\` and its ${keys.length - 1} platform builds`;
  noted.push(`npm ${which} (${licence}): ${reason}`);
}

// --- Python ----------------------------------------------------------------
const pythonPath = "scripts/licences-python.json";
let python = { packages: [] };
if (!existsSync(join(root, pythonPath))) {
  problems.push(
    `${pythonPath} is missing: run scripts/licence_audit_python.py`,
  );
} else {
  python = JSON.parse(read(pythonPath));
  const digest = createHash("sha256");
  for (const file of ["services/ai/requirements.txt", "eval/requirements.txt"])
    digest.update(read(file).replaceAll("\r\n", "\n"), "utf8");
  if (digest.digest("hex") !== python.requirements_sha256) {
    problems.push(
      `${pythonPath} is older than the requirement files: run scripts/licence_audit_python.py`,
    );
  }
  for (const pkg of python.packages) {
    const exception = manifest.pythonExceptions[pkg.name];
    if (permissive(pkg.licence)) continue;
    if (exception) {
      noted.push(
        `Python \`${pkg.name}\` ${pkg.version} (${exception.licence}): ${exception.reason}`,
      );
    } else {
      problems.push(
        `Python ${pkg.name} ${pkg.version}: licence "${pkg.licence}"`,
      );
    }
  }
}

// --- Models, datasets, fonts -------------------------------------------------
for (const kind of ["models", "datasets", "fonts"]) {
  for (const item of manifest[kind]) {
    if (!permissive(item.licence))
      problems.push(`${kind} ${item.name}: licence "${item.licence}"`);
  }
}

// --- The document ------------------------------------------------------------
const row = (cells) => `| ${cells.join(" | ")} |`;
const table = (head, rows) =>
  [row(head), row(head.map(() => "---")), ...rows.map(row)].join("\n");
const byName = (a, b) => a.name.localeCompare(b.name, "en");
const npmRows = [...npm.values()].sort(byName);
const count = (list, test) => list.filter(test).length;

const doc = `# Third-party licences

Generated by \`npm run licence:audit\` (\`scripts/licence-audit.mjs\`). Do not edit by hand. The audit fails on a missing licence or one outside the permissive list, unless \`scripts/licence-manifest.json\` holds a written exception. \`NOTICE\` holds the attributions.

Permissive list: ${manifest.allowed.join(", ")}.

## Summary

- npm packages in the lockfile: ${npmRows.length} (${count(npmRows, (p) => !p.dev)} shipped or used at run time, ${count(npmRows, (p) => p.dev)} for development only).
- Python packages, direct and transitive: ${python.packages.length} (${count(python.packages, (p) => p.direct)} direct).
- Models: ${manifest.models.length}. Datasets: ${manifest.datasets.length}. Fonts: ${manifest.fonts.length}.
- Result: ${problems.length === 0 ? "pass" : `${problems.length} problem(s), listed below`}.

## Exceptions, each with its reason

${noted.length > 0 ? noted.map((line) => `- ${line}`).join("\n") : "None."}
${problems.length > 0 ? `\n## Problems\n\n${problems.map((line) => `- ${line}`).join("\n")}\n` : ""}
## Models

${table(
  ["Model", "Source", "Licence", "Use"],
  manifest.models.map((m) => [m.name, `\`${m.source}\``, m.licence, m.use]),
)}

Revisions and weight-file hashes: \`docs/MODEL_CARD.md\`. Models left out on licence grounds: \`eval/bakeoff/CANDIDATES.md\`.

## Datasets

${table(
  ["Dataset", "Source", "Licence", "Use"],
  manifest.datasets.map((d) => [d.name, d.source, d.licence, d.use]),
)}

The team's own test set (\`data/testset\`) is not in the repository yet. Its licence is the team's to set.

## Fonts

${table(
  ["Font", "Source", "Licence", "Use"],
  manifest.fonts.map((f) => [f.name, f.source, f.licence, f.use]),
)}

## Tools the stack runs and does not ship in this repository

${table(
  ["Tool", "Licence", "Use"],
  manifest.tools.map((t) => [t.name, t.licence, t.use]),
)}

## Python packages

"Direct" marks a package named in \`services/ai/requirements.txt\` or \`eval/requirements.txt\`, or PyTorch. Read from the metadata of the installed packages by \`scripts/licence_audit_python.py\`.

${table(
  ["Package", "Version", "Licence", "Direct"],
  python.packages.map((p) => [
    p.name,
    p.version,
    p.licence,
    p.direct ? "yes" : "",
  ]),
)}

## npm packages

Read from \`package-lock.json\`. "Dev" marks a package used to build, test or lint, which reaches no user.

${table(
  ["Package", "Version", "Licence", "Dev"],
  npmRows.map((p) => [p.name, p.version, p.licence, p.dev ? "yes" : ""]),
)}
`;

const outPath = join(root, "docs", "THIRD_PARTY_LICENCES.md");
const check = process.argv.includes("--check");
if (check) {
  const onDisk = existsSync(outPath) ? readFileSync(outPath, "utf8") : "";
  if (onDisk.replaceAll("\r\n", "\n") !== doc)
    problems.push(
      "docs/THIRD_PARTY_LICENCES.md is stale: run npm run licence:audit",
    );
} else {
  writeFileSync(outPath, doc);
}

if (problems.length > 0) {
  console.error(`Licence audit: ${problems.length} problem(s).`);
  for (const line of problems) console.error(`  - ${line}`);
  process.exit(1);
}
console.log(
  `Licence audit passed: ${npmRows.length} npm packages, ${python.packages.length} Python packages, ` +
    `${manifest.models.length} models, ${manifest.datasets.length} datasets, ${noted.length} written exceptions.`,
);
