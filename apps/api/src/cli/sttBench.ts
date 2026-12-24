import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, extname, join, resolve } from "node:path";
import { LANGUAGE_CODES, type LanguageCode } from "@plainsight/shared";
import { loadEnvFile, REPO_ROOT } from "../config.js";
import { silentLogger } from "../log.js";
import { AiClientError, createHttpAiClient } from "../services/aiClient.js";
import {
  azureSettingsFromEnv,
  createAzureProvider,
} from "../services/stt/azure.js";
import { createLocalProvider } from "../services/stt/local.js";
import {
  clipCounts,
  normalise,
  normaliseFolded,
  normaliseToneless,
  rate,
} from "../services/stt/score.js";
import {
  createProviderSelector,
  sttSettingsFromEnv,
} from "../services/stt/select.js";
import type { TranscriptionProvider } from "../services/stt/types.js";

// Compares the transcription providers on your own clips: word error rate,
// character error rate and time, per provider and language.
//
//   npm run stt:bench
//   npm run stt:bench -- --clips path/to/clips
//   npm run stt:bench -- --counts counts.json   edit counts per clip, no text
//
// Layout (eval/stt-bench/README.md): one folder per language code, and beside
// each recording a .txt file of the same name with the reference transcript.
//
// The default provider needs the model service (npm run dev:ai). Azure runs
// only with AZURE_SPEECH_KEY and AZURE_SPEECH_ENDPOINT set; each clip it gets
// leaves this machine for Microsoft.
//
// It prints numbers and error codes only: no transcript, no reference, no
// file name.

const AUDIO_MIME: Record<string, string> = {
  ".webm": "audio/webm",
  ".mp4": "audio/mp4",
  ".m4a": "audio/mp4",
  ".ogg": "audio/ogg",
  ".opus": "audio/ogg",
  ".wav": "audio/wav",
  ".mp3": "audio/mpeg",
  ".flac": "audio/flac",
};
// The containers the Azure provider labels correctly (services/stt/azure.ts).
const AZURE_MIME = new Set(["audio/webm", "audio/mp4"]);

interface Clip {
  language: LanguageCode;
  audioPath: string;
  mime: string;
  reference: string;
}

interface Tally {
  clips: number;
  failed: number;
  wordEdits: number;
  wordRef: number;
  charEdits: number;
  charRef: number;
  ms: number;
}

const emptyTally = (): Tally => ({
  clips: 0,
  failed: 0,
  wordEdits: 0,
  wordRef: 0,
  charEdits: 0,
  charRef: 0,
  ms: 0,
});

const args = process.argv.slice(2);
const flag = (name: string): string | undefined => {
  const at = args.indexOf(name);
  return at >= 0 ? args[at + 1] : undefined;
};

loadEnvFile();
const clipsDir = resolve(
  process.env["INIT_CWD"] ?? process.cwd(),
  flag("--clips") ?? join(REPO_ROOT, "eval", "stt-bench", "clips"),
);

function findClips(): { clips: Clip[]; withoutReference: number } {
  const clips: Clip[] = [];
  let withoutReference = 0;
  for (const language of LANGUAGE_CODES) {
    const folder = join(clipsDir, language);
    if (!existsSync(folder)) continue;
    for (const name of readdirSync(folder).sort()) {
      const extension = extname(name).toLowerCase();
      const mime = AUDIO_MIME[extension];
      if (!mime) continue;
      const referencePath = join(
        folder,
        `${name.slice(0, -extension.length)}.txt`,
      );
      const reference = existsSync(referencePath)
        ? readFileSync(referencePath, "utf8").trim()
        : "";
      if (!reference) {
        withoutReference += 1;
        continue;
      }
      clips.push({ language, audioPath: join(folder, name), mime, reference });
    }
  }
  return { clips, withoutReference };
}

const { clips, withoutReference } = findClips();
if (withoutReference > 0)
  console.log(
    `Skipped ${withoutReference} recording(s) with no reference .txt file.`,
  );
if (clips.length === 0) {
  console.error(
    `No clips found in ${clipsDir}. See eval/stt-bench/README.md for the layout.`,
  );
  process.exit(1);
}

const aiServiceUrl = process.env["AI_SERVICE_URL"] ?? "http://localhost:8000";
const aiTimeout = Number(process.env["AI_TIMEOUT_MS"]);
const local = createLocalProvider(
  createHttpAiClient(
    aiServiceUrl,
    Number.isFinite(aiTimeout) && aiTimeout >= 1000 ? aiTimeout : 180_000,
  ),
);
const azure = createAzureProvider(azureSettingsFromEnv(process.env));
const providers: TranscriptionProvider[] = [local];
if (azure.configured()) {
  providers.push(azure);
  console.log(
    "Azure is configured: each supported clip is sent to Microsoft as well.",
  );
} else {
  console.log(
    "Azure is not configured (AZURE_SPEECH_KEY and AZURE_SPEECH_ENDPOINT): running the local provider only.",
  );
}

// What the app itself would do with today's settings, for the reader.
const selector = createProviderSelector({
  fallback: local,
  providers: [azure],
  settings: sttSettingsFromEnv(process.env),
  logger: silentLogger,
});
const languages = LANGUAGE_CODES.filter((code) =>
  clips.some((clip) => clip.language === code),
);
console.log(
  `With today's settings a report goes to: ${languages
    .map((code) => `${code} ${selector.pick(code).name}`)
    .join(", ")}.`,
);
console.log(`Clips: ${clips.length}. One at a time; this can take a while.\n`);

const tallies = new Map<string, Tally>();
const tallyFor = (provider: string, row: string): Tally => {
  const key = `${provider}\t${row}`;
  let tally = tallies.get(key);
  if (!tally) {
    tally = emptyTally();
    tallies.set(key, tally);
  }
  return tally;
};
// Only for --counts: one row per provider, clip and score, for error margins.
const perClip: Array<Record<string, string | number>> = [];
const failures = new Map<string, number>();
const skipped = new Map<string, number>();
const count = (map: Map<string, number>, key: string): void => {
  map.set(key, (map.get(key) ?? 0) + 1);
};

for (const provider of providers) {
  for (const clip of clips) {
    if (!provider.supports(clip.language)) {
      count(skipped, `${provider.name}: language ${clip.language}`);
      continue;
    }
    if (provider === azure && !AZURE_MIME.has(clip.mime)) {
      count(skipped, `${provider.name}: not a WebM or MP4 recording`);
      continue;
    }
    // The second Yorùbá and Hausa scores of the bake-off.
    const rows: Array<[string, (text: string) => string]> = [
      [clip.language, normalise],
      ["all", normalise],
    ];
    if (clip.language === "yo")
      rows.push(["yo, tone marks removed", normaliseToneless]);
    if (clip.language === "ha")
      rows.push(["ha, marks folded", normaliseFolded]);

    let text: string;
    let ms: number;
    try {
      const bytes = new Uint8Array(readFileSync(clip.audioPath));
      const heard = await provider.transcribe({
        audio: { bytes, mime: clip.mime },
        languageHint: clip.language,
      });
      text = heard.text;
      ms = heard.durationMs;
    } catch (error) {
      const code = error instanceof AiClientError ? error.code : "error";
      count(failures, `${provider.name}: ${code}`);
      for (const [row] of rows) tallyFor(provider.name, row).failed += 1;
      continue;
    }
    for (const [row, form] of rows) {
      const counts = clipCounts(form(clip.reference), form(text));
      const tally = tallyFor(provider.name, row);
      tally.clips += 1;
      tally.wordEdits += counts.wordEdits;
      tally.wordRef += counts.wordRef;
      tally.charEdits += counts.charEdits;
      tally.charRef += counts.charRef;
      tally.ms += ms;
      if (row !== "all")
        perClip.push({
          provider: provider.name,
          clip: basename(clip.audioPath, extname(clip.audioPath)),
          row,
          ...counts,
          ms,
        });
    }
  }
}

const percent = (edits: number, length: number): string =>
  length > 0 ? `${(100 * rate(edits, length)).toFixed(1)}%` : "-";
const header = [
  "Provider",
  "Language",
  "Clips",
  "Failed",
  "WER",
  "CER",
  "Time",
];
const table: string[][] = [header];
const rowOrder = [
  ...LANGUAGE_CODES,
  "ha, marks folded",
  "yo, tone marks removed",
  "all",
];
for (const provider of providers) {
  for (const row of rowOrder) {
    const tally = tallies.get(`${provider.name}\t${row}`);
    if (!tally) continue;
    table.push([
      provider.name,
      row,
      String(tally.clips),
      String(tally.failed),
      percent(tally.wordEdits, tally.wordRef),
      percent(tally.charEdits, tally.charRef),
      tally.clips > 0 ? `${(tally.ms / tally.clips / 1000).toFixed(1)} s` : "-",
    ]);
  }
}
const widths = header.map((_, column) =>
  Math.max(...table.map((line) => line[column]?.length ?? 0)),
);
for (const line of table)
  console.log(
    line
      .map((cell, column) => cell.padEnd(widths[column] ?? 0))
      .join("  ")
      .trimEnd(),
  );

console.log(
  "\nWER and CER: total edits over total reference length, after the bake-off's normalisation. Time: mean per clip, as the provider reports it.",
);
for (const [reason, times] of skipped)
  console.log(`Skipped ${times} clip(s), ${reason}.`);
for (const [reason, times] of failures)
  console.log(`Failed ${times} clip(s), ${reason}.`);
if ([...failures.keys()].some((key) => key.includes("ai_unreachable")))
  console.log(
    `The model service did not answer at ${aiServiceUrl}. Start it with: npm run dev:ai`,
  );

const countsFile = flag("--counts");
if (countsFile) {
  const target = resolve(process.env["INIT_CWD"] ?? process.cwd(), countsFile);
  writeFileSync(target, `${JSON.stringify(perClip, null, 1)}\n`);
  console.log("Edit counts per clip written, with clip names and no text.");
}

const scored = [...tallies.values()].some((tally) => tally.clips > 0);
process.exit(scored ? 0 : 1);
