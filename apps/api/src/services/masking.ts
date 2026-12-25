/**
 * Rule-based masking of personal names in report text, for exports.
 *
 * The limit, stated plainly: the rules catch a name that follows a title
 * ("Alhaji Musa Bello") or an introducing phrase ("named Musa Bello",
 * "one man called Musa"). They miss a bare name ("Musa told voters to
 * leave"), a name written in lower case, a name on the line after its title,
 * and a name the speech model misspelt. When in doubt after a title they mask
 * a word too many, not one too few. Masking is a help for a human who checks an export. The tool
 * publishes nothing itself.
 *
 * The code is a tokeniser and a single left-to-right pass, so run time grows
 * in step with the input and no regular expression can backtrack badly.
 */

/** Titles after which a personal name is masked. Lower-case, without a trailing dot. */
export const NAME_TITLES: readonly string[] = [
  "alhaji",
  "alhaja",
  "hajiya",
  "hajia",
  "chief",
  "mr",
  "mrs",
  "ms",
  "miss",
  "dr",
  "prof",
  "professor",
  "hon",
  "honourable",
  "mallam",
  "malam",
  "mallama",
  "oga",
  "madam",
  "madame",
  "engr",
  "engineer",
  "barr",
  "barrister",
  "pastor",
  "imam",
  "sheikh",
  "rev",
  "reverend",
  "sir",
  "senator",
  "sen",
  "gov",
  "governor",
  "otunba",
  "oba",
  "emir",
  "baba",
  "mama",
  "iya",
  "comrade",
  "evangelist",
  "bishop",
  "prince",
  "princess",
  "elder",
  "deacon",
  "deaconess",
  "captain",
  "capt",
  "major",
  "col",
  "colonel",
  "general",
  "gen",
  "inspector",
  "sergeant",
  "sgt",
  "officer",
  "corporal",
  "cpl",
  "nurse",
  "aunty",
  "auntie",
  "uncle",
  "brother",
  "sister",
  "bro",
  "sis",
  "mazi",
  "nze",
  "lolo",
  "ichie",
  "igwe",
  "eze",
  "obi",
  "sarki",
  "waziri",
  "galadima",
];

/** The text that stands in for a masked name. */
export const NAME_TOKEN = "[name]";

export interface MaskResult {
  text: string;
  /** Count of names replaced. */
  masked: number;
}

/** Common words that follow a title in ordinary speech and are not names. */
const STOP_WORDS: ReadonlySet<string> = new Set([
  "in",
  "of",
  "the",
  "and",
  "at",
  "on",
  "is",
  "was",
  "said",
  "told",
  "came",
  "for",
  "to",
  "from",
  "with",
  "who",
  "that",
  "this",
  "he",
  "she",
  "they",
  "we",
  "i",
  "a",
  "an",
  "it",
  "but",
  "then",
  "when",
  "has",
  "had",
  "are",
  "were",
  "will",
  "did",
  "do",
  "does",
]);

/**
 * Words that name an office, not a person. After a title they are skipped,
 * and only a name that follows them is masked: "Chief Electoral Officer"
 * stays as it is, "Chief Justice Adeyemi" becomes "Chief Justice [name]".
 * Lower-case; a possessive "'s" is ignored when comparing.
 */
const OFFICE_WORDS: ReadonlySet<string> = new Set([
  "electoral",
  "returning",
  "presiding",
  "collation",
  "executive",
  "justice",
  "judge",
  "medical",
  "security",
  "police",
  "commissioner",
  "registrar",
  "secretary",
  "director",
  "chairman",
  "chairperson",
  "supervisor",
  "coordinator",
  "superintendent",
  "officer",
  "officers",
  "agent",
  "agents",
  "official",
  "officials",
]);

function isOfficeWord(token: Token | undefined): boolean {
  if (token === undefined || token.kind !== "word") return false;
  const word = token.text.toLowerCase().replace(/['’]s$/u, "");
  return OFFICE_WORDS.has(word);
}

/** Particles allowed between two name words. */
const PARTICLES: ReadonlySet<string> = new Set(["bin", "ibn", "de", "van"]);

/** Phrases that introduce a name. Each is a list of lower-case words. */
const INTRODUCERS: readonly (readonly string[])[] = [
  ["wey", "dem", "dey", "call"],
  ["known", "as"],
  ["by", "name"],
  ["name", "is"],
  ["name", "na"],
  ["named"],
  ["called"],
];

const TITLE_SET: ReadonlySet<string> = new Set(NAME_TITLES);
const MAX_NAME_WORDS = 3;

type TokenKind = "word" | "mask" | "punct" | "space";

interface Token {
  kind: TokenKind;
  text: string;
  /** For space tokens: true when the run holds a line break. */
  newline: boolean;
}

const TOKEN_PATTERN = /\[name\]|[\p{L}\p{M}\p{N}'’-]+|\s+|[^\s]/gu;
const NAME_WORD_PATTERN = /^\p{Lu}[\p{L}\p{M}'’-]*$/u;
const LINE_BREAK_PATTERN = /[\p{Zl}\p{Zp}]/u;
/** A letter that stands for a name: the "A" of "Mr A. Bello". */
const INITIAL_PATTERN = /^\p{Lu}\p{M}*$/u;
/** What may stand between a title and its name: `Officer: Musa`, `Chief "Musa"`. */
const OPENERS: ReadonlySet<string> = new Set([":", "(", "[", '"', "“", "‘"]);
/**
 * Election and service acronyms that are no name. Any other word in capitals
 * after a title counts as one: people write "Chief MUSA BELLO".
 */
const ACRONYMS: ReadonlySet<string> = new Set(
  "INEC BVAS IREV PU PUS PVC PVCS LGA LGAS SPO PO APO RO ARO RAC NYSC NPF DPO DSS NSCDC EFCC ICPC FCT NGO CSO ID SIM TV CCTV SMS OK".split(
    " ",
  ),
);

function tokenise(text: string): Token[] {
  const tokens: Token[] = [];
  for (const match of text.matchAll(TOKEN_PATTERN)) {
    const piece = match[0];
    if (piece === NAME_TOKEN) {
      tokens.push({ kind: "mask", text: piece, newline: false });
    } else if (/^\s/u.test(piece)) {
      tokens.push({
        kind: "space",
        text: piece,
        newline:
          piece.includes("\n") ||
          piece.includes("\r") ||
          LINE_BREAK_PATTERN.test(piece),
      });
    } else if (/^[\p{L}\p{M}\p{N}'’-]/u.test(piece)) {
      tokens.push({ kind: "word", text: piece, newline: false });
    } else {
      tokens.push({ kind: "punct", text: piece, newline: false });
    }
  }
  return tokens;
}

function isNameWord(token: Token | undefined): boolean {
  if (token === undefined || token.kind !== "word") return false;
  const word = token.text.replace(/^['’]/u, "");
  if (!NAME_WORD_PATTERN.test(word)) return false;
  if (ACRONYMS.has(word)) return false;
  return !STOP_WORDS.has(word.toLowerCase());
}

function isTitle(token: Token | undefined): boolean {
  return (
    token !== undefined &&
    token.kind === "word" &&
    TITLE_SET.has(token.text.toLowerCase())
  );
}

/** Index of the next token after optional same-line spacing, or -1 across a line break. */
function skipSpace(tokens: readonly Token[], index: number): number {
  const token = tokens[index];
  if (token !== undefined && token.kind === "space") {
    return token.newline ? -1 : index + 1;
  }
  return index;
}

/** Index after spacing and the opening punctuation that may precede a name. */
function skipOpeners(tokens: readonly Token[], index: number): number {
  let at = skipSpace(tokens, index);
  while (at >= 0 && OPENERS.has(tokens[at]?.text ?? "")) {
    at = skipSpace(tokens, at + 1);
  }
  return at;
}

/** Index of the name word after one or more initials ("A. B. Bello"), or -1. */
function nameAfterInitials(tokens: readonly Token[], index: number): number {
  let at = index;
  while (at >= 0) {
    const token = tokens[at];
    if (token?.kind !== "word" || !INITIAL_PATTERN.test(token.text)) break;
    if (tokens[at + 1]?.text !== ".") break;
    at = skipSpace(tokens, at + 2);
  }
  return at > index && isNameWord(tokens[at]) ? at : -1;
}

/** Index of the word after exactly one same-line space, or -1. */
function wordAfterSpace(tokens: readonly Token[], index: number): number {
  const token = tokens[index + 1];
  if (token === undefined || token.kind !== "space" || token.newline) return -1;
  return index + 2;
}

/** Index of the last word of an introducing phrase that starts at `start`, or -1. */
function matchPhrase(
  tokens: readonly Token[],
  start: number,
  phrase: readonly string[],
): number {
  let index = start;
  for (let n = 0; n < phrase.length; n += 1) {
    const token = tokens[index];
    if (token === undefined || token.kind !== "word") return -1;
    if (token.text.toLowerCase() !== phrase[n]) return -1;
    if (n === phrase.length - 1) return index;
    index = wordAfterSpace(tokens, index);
    if (index < 0) return -1;
  }
  return -1;
}

/**
 * Mask the name that starts at `from`, after any stacked titles. Returns the
 * index at which scanning resumes, or -1 when nothing was masked.
 */
function maskNameAt(tokens: Token[], from: number): number {
  let position = from;

  // Stacked titles stay when a name (or an earlier mask) follows them.
  for (;;) {
    const at = skipSpace(tokens, position);
    const token = at < 0 ? undefined : tokens[at];
    if (token === undefined || !isTitle(token)) break;
    let after = at + 1;
    const dot = tokens[after];
    if (dot !== undefined && dot.kind === "punct" && dot.text === ".")
      after += 1;
    const next = skipSpace(tokens, after);
    const following = next < 0 ? undefined : tokens[next];
    if (
      following !== undefined &&
      (following.kind === "mask" || isNameWord(following))
    ) {
      position = after;
    } else {
      break;
    }
  }

  let first = skipOpeners(tokens, position);
  // An office after the title ("Chief Electoral Officer") is no name; a name
  // may still follow it.
  while (
    first >= 0 &&
    isNameWord(tokens[first]) &&
    isOfficeWord(tokens[first])
  ) {
    first = wordAfterSpace(tokens, first);
  }
  if (first < 0) return -1;
  const afterInitials = nameAfterInitials(tokens, first);
  if (afterInitials < 0 && !isNameWord(tokens[first])) return -1;

  let last = Math.max(first, afterInitials);
  let words = 1;
  while (words < MAX_NAME_WORDS) {
    const next = wordAfterSpace(tokens, last);
    if (next < 0) break;
    const candidate = tokens[next];
    const initialled = nameAfterInitials(tokens, next);
    if (initialled >= 0) {
      last = initialled;
      words += 1;
      continue;
    }
    if (isNameWord(candidate)) {
      last = next;
      words += 1;
      continue;
    }
    if (
      candidate !== undefined &&
      candidate.kind === "word" &&
      PARTICLES.has(candidate.text.toLowerCase())
    ) {
      const afterParticle = wordAfterSpace(tokens, next);
      if (afterParticle >= 0 && isNameWord(tokens[afterParticle])) {
        last = afterParticle;
        words += 1;
        continue;
      }
    }
    break;
  }

  const head = tokens[first];
  if (head === undefined) return -1;
  head.kind = "mask";
  head.text = NAME_TOKEN;
  for (let k = first + 1; k <= last; k += 1) {
    const tail = tokens[k];
    if (tail !== undefined) {
      tail.kind = "space";
      tail.text = "";
    }
  }
  return last + 1;
}

/**
 * Replace personal names that follow a title or an introducing phrase with
 * `[name]`. Pure, and safe on empty and very long input.
 */
export function maskNames(text: string): MaskResult {
  if (text.length === 0) return { text, masked: 0 };

  const tokens = tokenise(text);
  let masked = 0;
  let i = 0;
  while (i < tokens.length) {
    const token = tokens[i];
    if (token === undefined || token.kind !== "word") {
      i += 1;
      continue;
    }

    let resume = -1;
    if (isTitle(token)) {
      let after = i + 1;
      const dot = tokens[after];
      if (dot !== undefined && dot.kind === "punct" && dot.text === ".")
        after += 1;
      resume = maskNameAt(tokens, after);
    } else {
      for (const phrase of INTRODUCERS) {
        const end = matchPhrase(tokens, i, phrase);
        if (end >= 0) {
          resume = maskNameAt(tokens, end + 1);
          break;
        }
      }
    }

    if (resume >= 0) {
      masked += 1;
      i = resume;
    } else {
      i += 1;
    }
  }

  return { text: tokens.map((t) => t.text).join(""), masked };
}
