// Scoring helpers for speech transcripts. A port of eval/bakeoff/normalise.py
// and the edit-distance part of eval/bakeoff/metrics.py, so the app scores a
// transcript the same way the bake-off did. Keep the two in step.
//
// Python walks a string by code point, JavaScript by UTF-16 unit. Every loop
// here walks by code point, so an astral character counts once.

// Characters that different keyboards use for the apostrophe or the glottal stop.
const APOSTROPHES = [
  "\u2019", // right single quotation mark
  "\u2018", // left single quotation mark
  "\u02BC", // modifier letter apostrophe
  "\u02BB", // modifier letter turned comma
  "`", // grave accent used as a quote
  "\u00B4", // acute accent used as a quote
];

// Combining marks that write Yorùbá tone: grave, acute, macron, vertical line
// above, circumflex and caron.
const TONE_MARKS = new Set([
  "\u0300",
  "\u0301",
  "\u0304",
  "\u030D",
  "\u0302",
  "\u030C",
]);

// Hausa hooked letters and the plain letter each one folds to. Unicode does not
// decompose them, so NFD alone leaves them in place.
const HOOKED = new Map([
  ["\u0253", "b"],
  ["\u0257", "d"],
  ["\u0199", "k"],
  ["\u01B4", "y"],
]);

// Punctuation, symbols, separators and control characters split words.
const SPLITTER = /^[\p{P}\p{S}\p{Z}\p{C}]$/u;

// The characters Python's str.split() treats as white space.
const PY_WHITESPACE = new Set(
  "\t\n\v\f\r\u001C\u001D\u001E\u001F \u0085\u00A0\u1680\u2028\u2029\u202F\u205F\u3000\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200A",
);

/** Splits on runs of white space and drops empty pieces, like str.split(). */
function splitWords(text: string): string[] {
  const words: string[] = [];
  let current = "";
  for (const ch of text) {
    if (PY_WHITESPACE.has(ch)) {
      if (current) words.push(current);
      current = "";
    } else {
      current += ch;
    }
  }
  if (current) words.push(current);
  return words;
}

function trimQuotes(input: string): string {
  let word = input;
  if (word.replace(/^'+|'+$/g, "") === "") return "";
  const quoted = word.startsWith("'") && word.endsWith("'");
  word = word.replace(/'+$/, "");
  if (quoted) {
    word = word.replace(/^'+/, "");
  } else {
    // Collapse a run of leading apostrophes to one.
    const stripped = word.replace(/^'+/, "");
    if (stripped.length !== word.length) word = `'${stripped}`;
  }
  return word;
}

/** The form of `text` that the scorer compares. */
export function normalise(input: string): string {
  let text = input.normalize("NFC");
  for (const mark of APOSTROPHES) text = text.split(mark).join("'");
  // Lower-casing can leave a decomposed sequence (for example from "İ").
  text = text.toLowerCase().normalize("NFC");

  let spaced = "";
  for (const ch of text) spaced += ch !== "'" && SPLITTER.test(ch) ? " " : ch;

  const words: string[] = [];
  for (const raw of splitWords(spaced)) {
    const word = trimQuotes(raw);
    if (word) words.push(word);
  }
  return words.join(" ");
}

/** Removes tone diacritics and keeps underdots. */
export function stripToneMarks(text: string): string {
  let kept = "";
  for (const ch of text.normalize("NFD")) if (!TONE_MARKS.has(ch)) kept += ch;
  return kept.normalize("NFC");
}

/** `normalise`, then tone marks removed. */
export function normaliseToneless(text: string): string {
  return stripToneMarks(normalise(text));
}

/**
 * Folds hooked letters, then removes every diacritic and apostrophe. Expects
 * text that went through `normalise`: lower case, one apostrophe form.
 */
export function foldMarks(text: string): string {
  let plain = "";
  for (const ch of text) plain += HOOKED.get(ch) ?? ch;
  let kept = "";
  for (const ch of plain.normalize("NFD"))
    if (ch !== "'" && !/^\p{Mn}$/u.test(ch)) kept += ch;
  return kept.normalize("NFC");
}

/** `normalise`, then all marks folded: the second Hausa score. */
export function normaliseFolded(text: string): string {
  return foldMarks(normalise(text));
}

/** Levenshtein distance between two token sequences. */
export function editDistance(
  ref: readonly string[],
  hyp: readonly string[],
): number {
  let longer = ref;
  let shorter = hyp;
  if (longer.length < shorter.length) [longer, shorter] = [shorter, longer];
  let previous = Array.from({ length: shorter.length + 1 }, (_, j) => j);
  for (let i = 1; i <= longer.length; i += 1) {
    const current = [i];
    for (let j = 1; j <= shorter.length; j += 1) {
      const cost = longer[i - 1] === shorter[j - 1] ? 0 : 1;
      current.push(
        Math.min(
          (previous[j] as number) + 1,
          (current[j - 1] as number) + 1,
          (previous[j - 1] as number) + cost,
        ),
      );
    }
    previous = current;
  }
  return previous[previous.length - 1] as number;
}

/** Edits and reference lengths for one clip. */
export interface ClipCounts {
  wordEdits: number;
  wordRef: number;
  charEdits: number;
  charRef: number;
}

/**
 * Counts edits for one normalised reference and hypothesis. Characters include
 * the single spaces between words, so a wrong word break costs one edit.
 */
export function clipCounts(ref: string, hyp: string): ClipCounts {
  const refWords = splitWords(ref);
  const hypWords = splitWords(hyp);
  const refChars = Array.from(ref);
  return {
    wordEdits: editDistance(refWords, hypWords),
    wordRef: refWords.length,
    charEdits: editDistance(refChars, Array.from(hyp)),
    charRef: refChars.length,
  };
}

/** Edits over reference length; 0 when there is no reference. */
export function rate(edits: number, length: number): number {
  return length ? edits / length : 0;
}
