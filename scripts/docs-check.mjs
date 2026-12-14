// Placeholder check for the submission documents (prompt 08, acceptance
// check 5).  npm run docs:check
//
// Each document must exist and hold no placeholder: no TODO, no template
// marker in angle brackets, no "Status: outline" or "Status: template", no
// unticked "pending" note. Exits 1 and names each file and line otherwise.
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

/** The documents the submission needs, with the person who owns each. */
const DOCUMENTS = [
  ["README.md", "Tofa"],
  ["LICENSE", "Tofa"],
  ["NOTICE", "Tofa"],
  ["docs/ARCHITECTURE.md", "Tofa"],
  ["docs/MODEL_CARD.md", "Tofa"],
  ["docs/API_REFERENCE.md", "Tofa"],
  ["docs/EVALUATION_REPORT.md", "Tofa"],
  ["docs/SECURITY.md", "Tofa"],
  ["docs/AI_ASSISTANCE_LOG.md", "Tofa"],
  ["docs/THIRD_PARTY_LICENCES.md", "Tofa"],
  ["docs/fresh-clone-test.md", "Tofa"],
  ["docs/PROBLEM_STATEMENT.md", "Bunmi"],
  ["docs/SAFETY_AND_LIMITATIONS.md", "Bunmi"],
  ["docs/DATASHEET.md", "Bunmi"],
  ["docs/METHODOLOGY.md", "Bunmi"],
  ["docs/DEMO_SCRIPT.md", "Bunmi"],
];

const MARKERS = [
  [/\bTODO\b/, "TODO"],
  [/<(placeholder|team rep|date|name|your[^>]*)>/i, "template marker"],
  [/Status: (outline|template)/i, "status line of an unfinished document"],
  [/\*Pending\.?\*|\*pending[^*]*\*/, "pending note"],
  [/\bDRAFT FOR BUNMI\b/, "draft waiting for Bunmi"],
  [/^- Sign-off: PENDING/, "AI-assisted work with no human sign-off"],
  [/Tofa: PENDING \|/, "security proof not yet checked by Tofa"],
  [
    /Waiting for the team's test set|waiting for data/i,
    "result waiting for the test set",
  ],
];

let failures = 0;
for (const [path, owner] of DOCUMENTS) {
  const full = join(root, path);
  if (!existsSync(full)) {
    console.log(`MISSING  ${path}  (${owner})`);
    failures += 1;
    continue;
  }
  const lines = readFileSync(full, "utf8").split(/\r?\n/);
  const hits = [];
  lines.forEach((line, index) => {
    for (const [pattern, label] of MARKERS) {
      if (pattern.test(line)) hits.push(`  line ${index + 1}: ${label}`);
    }
  });
  if (hits.length === 0) {
    console.log(`ok       ${path}`);
  } else {
    failures += 1;
    console.log(`OPEN     ${path}  (${owner}, ${hits.length})`);
    for (const hit of hits.slice(0, 8)) console.log(hit);
    if (hits.length > 8) console.log(`  and ${hits.length - 8} more`);
  }
}

if (failures > 0) {
  console.log(
    `\nDocuments check: ${failures} of ${DOCUMENTS.length} still open.`,
  );
  process.exit(1);
}
console.log(
  `\nDocuments check passed: ${DOCUMENTS.length} documents, no placeholder.`,
);
