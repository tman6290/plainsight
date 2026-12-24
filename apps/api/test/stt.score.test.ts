import { describe, expect, it } from "vitest";
import {
  clipCounts,
  editDistance,
  normalise,
  normaliseFolded,
  normaliseToneless,
  rate,
  stripToneMarks,
  type ClipCounts,
} from "../src/services/stt/score.js";

// The expected values below come from the Python scorer: normalise and
// normalise_toneless in eval/bakeoff/normalise.py, and clip_counts in
// eval/bakeoff/metrics.py. All text is invented for this test. To regenerate
// them, run those functions on each pair (clip_counts on the two normalised
// strings) and paste the results. Never edit a value to make a test pass.

interface Case {
  name: string;
  ref: string;
  hyp: string;
  normRef: string;
  normHyp: string;
  tonelessRef: string;
  counts: ClipCounts;
}

const CASES: Case[] = [
  {
    name: "yo tones composed",
    ref: "\u1eccm\u1ecd n\u00e1\u00e0 \u0144 l\u1ecd s\u00ed \u1ecdj\u00e0",
    hyp: "omo naa n lo si oj\u00e0",
    normRef: "\u1ecdm\u1ecd n\u00e1\u00e0 \u0144 l\u1ecd s\u00ed \u1ecdj\u00e0",
    normHyp: "omo naa n lo si oj\u00e0",
    tonelessRef: "\u1ecdm\u1ecd naa n l\u1ecd si \u1ecdja",
    counts: { wordEdits: 6, wordRef: 6, charEdits: 8, charRef: 19 },
  },
  {
    name: "yo tones decomposed",
    ref: "O\u0323\u0300ma\u0301 \u1e63e\u0301 e\u0323\u0301ni",
    hyp: "\u1ecc\u0300ma \u1e63\u00e9 \u1eb9\u0301ni",
    normRef: "\u1ecd\u0300m\u00e1 \u1e63\u00e9 \u1eb9\u0301ni",
    normHyp: "\u1ecd\u0300ma \u1e63\u00e9 \u1eb9\u0301ni",
    tonelessRef: "\u1ecdma \u1e63e \u1eb9ni",
    counts: { wordEdits: 1, wordRef: 3, charEdits: 1, charRef: 12 },
  },
  {
    name: "yo mixed forms",
    ref: "\u1ecd\u0300ga\u0301 w\u00e1",
    hyp: "o\u0323\u0300ga\u0301 wa",
    normRef: "\u1ecd\u0300g\u00e1 w\u00e1",
    normHyp: "\u1ecd\u0300g\u00e1 wa",
    tonelessRef: "\u1ecdga wa",
    counts: { wordEdits: 1, wordRef: 2, charEdits: 1, charRef: 7 },
  },
  {
    name: "yo underdot vs plain",
    ref: "\u1e63\u00e9 \u1eb9",
    hyp: "se e",
    normRef: "\u1e63\u00e9 \u1eb9",
    normHyp: "se e",
    tonelessRef: "\u1e63e \u1eb9",
    counts: { wordEdits: 2, wordRef: 2, charEdits: 3, charRef: 4 },
  },
  {
    name: "yo upper case",
    ref: "\u00c0\u00c0R\u00d2 \u00d2R\u00d2",
    hyp: "\u00e0r\u00f2 \u00f2r\u00f2",
    normRef: "\u00e0\u00e0r\u00f2 \u00f2r\u00f2",
    normHyp: "\u00e0r\u00f2 \u00f2r\u00f2",
    tonelessRef: "aaro oro",
    counts: { wordEdits: 1, wordRef: 2, charEdits: 1, charRef: 8 },
  },
  {
    name: "ha hooked letters",
    ref: "\u0253arawo \u0257an \u0199aramin \u01b4a",
    hyp: "barawo dan karamin ya",
    normRef: "\u0253arawo \u0257an \u0199aramin \u01b4a",
    normHyp: "barawo dan karamin ya",
    tonelessRef: "\u0253arawo \u0257an \u0199aramin \u01b4a",
    counts: { wordEdits: 4, wordRef: 4, charEdits: 4, charRef: 21 },
  },
  {
    name: "ha leading apos straight",
    ref: "'yan sana'a",
    hyp: "yan sana'a",
    normRef: "'yan sana'a",
    normHyp: "yan sana'a",
    tonelessRef: "'yan sana'a",
    counts: { wordEdits: 1, wordRef: 2, charEdits: 1, charRef: 11 },
  },
  {
    name: "ha apos U+2019",
    ref: "\u2019yan sana\u2019a",
    hyp: "'yan sana'a",
    normRef: "'yan sana'a",
    normHyp: "'yan sana'a",
    tonelessRef: "'yan sana'a",
    counts: { wordEdits: 0, wordRef: 2, charEdits: 0, charRef: 11 },
  },
  {
    name: "ha apos U+2018",
    ref: "\u2018yan sana\u2018a",
    hyp: "'yan sana a",
    normRef: "'yan sana'a",
    normHyp: "'yan sana a",
    tonelessRef: "'yan sana'a",
    counts: { wordEdits: 2, wordRef: 2, charEdits: 1, charRef: 11 },
  },
  {
    name: "ha apos U+02BC",
    ref: "\u02bcyan sana\u02bca",
    hyp: "'yan sanaa",
    normRef: "'yan sana'a",
    normHyp: "'yan sanaa",
    tonelessRef: "'yan sana'a",
    counts: { wordEdits: 1, wordRef: 2, charEdits: 1, charRef: 11 },
  },
  {
    name: "ha apos U+02BB",
    ref: "\u02bbyan sana\u02bba",
    hyp: "'yan sana'a",
    normRef: "'yan sana'a",
    normHyp: "'yan sana'a",
    tonelessRef: "'yan sana'a",
    counts: { wordEdits: 0, wordRef: 2, charEdits: 0, charRef: 11 },
  },
  {
    name: "ha apos grave acute",
    ref: "`yan sana\u00b4a",
    hyp: "'yan sana`a",
    normRef: "'yan sana'a",
    normHyp: "'yan sana'a",
    tonelessRef: "'yan sana'a",
    counts: { wordEdits: 0, wordRef: 2, charEdits: 0, charRef: 11 },
  },
  {
    name: "ha doubled leading apos",
    ref: "''yan ''ya",
    hyp: "'yan 'ya",
    normRef: "'yan 'ya",
    normHyp: "'yan 'ya",
    tonelessRef: "'yan 'ya",
    counts: { wordEdits: 0, wordRef: 2, charEdits: 0, charRef: 8 },
  },
  {
    name: "ig dotted letters",
    ref: "\u1ecbd\u1ecb \u1ecdn\u1ee5 \u1e45",
    hyp: "idi onu n",
    normRef: "\u1ecbd\u1ecb \u1ecdn\u1ee5 \u1e45",
    normHyp: "idi onu n",
    tonelessRef: "\u1ecbd\u1ecb \u1ecdn\u1ee5 \u1e45",
    counts: { wordEdits: 3, wordRef: 3, charEdits: 5, charRef: 9 },
  },
  {
    name: "ig hyphen",
    ref: "ndi-ala ofe-oha",
    hyp: "ndi ala ofe oha",
    normRef: "ndi ala ofe oha",
    normHyp: "ndi ala ofe oha",
    tonelessRef: "ndi ala ofe oha",
    counts: { wordEdits: 0, wordRef: 4, charEdits: 0, charRef: 15 },
  },
  {
    name: "ig decomposed dots",
    ref: "i\u0323gbo o\u0323ru\u0323",
    hyp: "\u1ecbgbo \u1ecdr\u1ee5",
    normRef: "\u1ecbgbo \u1ecdr\u1ee5",
    normHyp: "\u1ecbgbo \u1ecdr\u1ee5",
    tonelessRef: "\u1ecbgbo \u1ecdr\u1ee5",
    counts: { wordEdits: 0, wordRef: 2, charEdits: 0, charRef: 8 },
  },
  {
    name: "en contractions",
    ref: "Don't go, it's late",
    hyp: "dont go its late",
    normRef: "don't go it's late",
    normHyp: "dont go its late",
    tonelessRef: "don't go it's late",
    counts: { wordEdits: 2, wordRef: 4, charEdits: 2, charRef: 18 },
  },
  {
    name: "en quoted words",
    ref: "She said 'hello' and 'goodbye'",
    hyp: "she said hello and goodbye",
    normRef: "she said hello and goodbye",
    normHyp: "she said hello and goodbye",
    tonelessRef: "she said hello and goodbye",
    counts: { wordEdits: 0, wordRef: 5, charEdits: 0, charRef: 26 },
  },
  {
    name: "en trailing apos",
    ref: "the dogs' bowls",
    hyp: "the dogs bowls",
    normRef: "the dogs bowls",
    normHyp: "the dogs bowls",
    tonelessRef: "the dogs bowls",
    counts: { wordEdits: 0, wordRef: 3, charEdits: 0, charRef: 14 },
  },
  {
    name: "lone apostrophes",
    ref: "' '' ''' a",
    hyp: "a",
    normRef: "a",
    normHyp: "a",
    tonelessRef: "a",
    counts: { wordEdits: 0, wordRef: 1, charEdits: 0, charRef: 1 },
  },
  {
    name: "punctuation",
    ref: 'Well... (maybe)! Yes? No; ok: fine - "fun"',
    hyp: "well maybe yes no ok fine fun",
    normRef: "well maybe yes no ok fine fun",
    normHyp: "well maybe yes no ok fine fun",
    tonelessRef: "well maybe yes no ok fine fun",
    counts: { wordEdits: 0, wordRef: 7, charEdits: 0, charRef: 29 },
  },
  {
    name: "symbols and currency",
    ref: "cost \u20a610 + 5% = ok \u00a9",
    hyp: "cost 10 5 ok",
    normRef: "cost 10 5 ok",
    normHyp: "cost 10 5 ok",
    tonelessRef: "cost 10 5 ok",
    counts: { wordEdits: 0, wordRef: 4, charEdits: 0, charRef: 12 },
  },
  {
    name: "digits",
    ref: "5 people came on day 12",
    hyp: "five people came on day 12",
    normRef: "5 people came on day 12",
    normHyp: "five people came on day 12",
    tonelessRef: "5 people came on day 12",
    counts: { wordEdits: 1, wordRef: 6, charEdits: 4, charRef: 23 },
  },
  {
    name: "empty both",
    ref: "",
    hyp: "",
    normRef: "",
    normHyp: "",
    tonelessRef: "",
    counts: { wordEdits: 0, wordRef: 0, charEdits: 0, charRef: 0 },
  },
  {
    name: "empty ref",
    ref: "",
    hyp: "some words here",
    normRef: "",
    normHyp: "some words here",
    tonelessRef: "",
    counts: { wordEdits: 3, wordRef: 0, charEdits: 15, charRef: 0 },
  },
  {
    name: "empty hyp",
    ref: "some words here",
    hyp: "",
    normRef: "some words here",
    normHyp: "",
    tonelessRef: "some words here",
    counts: { wordEdits: 3, wordRef: 3, charEdits: 15, charRef: 15 },
  },
  {
    name: "whitespace only",
    ref: " \t\n ",
    hyp: "",
    normRef: "",
    normHyp: "",
    tonelessRef: "",
    counts: { wordEdits: 0, wordRef: 0, charEdits: 0, charRef: 0 },
  },
  {
    name: "repeated whitespace",
    ref: "a   b\t\tc\n\nd",
    hyp: "a b c d",
    normRef: "a b c d",
    normHyp: "a b c d",
    tonelessRef: "a b c d",
    counts: { wordEdits: 0, wordRef: 4, charEdits: 0, charRef: 7 },
  },
  {
    name: "nbsp and ideographic",
    ref: "a\u00a0b\u3000c\u2003d",
    hyp: "a b c d",
    normRef: "a b c d",
    normHyp: "a b c d",
    tonelessRef: "a b c d",
    counts: { wordEdits: 0, wordRef: 4, charEdits: 0, charRef: 7 },
  },
  {
    name: "control chars",
    ref: "a\u0000b\u001fc\u200bd",
    hyp: "a b c d",
    normRef: "a b c d",
    normHyp: "a b c d",
    tonelessRef: "a b c d",
    counts: { wordEdits: 0, wordRef: 4, charEdits: 0, charRef: 7 },
  },
  {
    name: "emoji",
    ref: "good \ud83d\ude00 job",
    hyp: "good job",
    normRef: "good job",
    normHyp: "good job",
    tonelessRef: "good job",
    counts: { wordEdits: 0, wordRef: 2, charEdits: 0, charRef: 8 },
  },
  {
    name: "emoji adjacent",
    ref: "ok\ud83d\ude00\ud83d\ude00ok",
    hyp: "ok ok",
    normRef: "ok ok",
    normHyp: "ok ok",
    tonelessRef: "ok ok",
    counts: { wordEdits: 0, wordRef: 2, charEdits: 0, charRef: 5 },
  },
  {
    name: "astral letter",
    ref: "a\ud835\udc00b",
    hyp: "a b",
    normRef: "a\ud835\udc00b",
    normHyp: "a b",
    tonelessRef: "a\ud835\udc00b",
    counts: { wordEdits: 2, wordRef: 1, charEdits: 1, charRef: 3 },
  },
  {
    name: "upper case",
    ref: "THE QUICK Brown FOX",
    hyp: "the quick brown fox",
    normRef: "the quick brown fox",
    normHyp: "the quick brown fox",
    tonelessRef: "the quick brown fox",
    counts: { wordEdits: 0, wordRef: 4, charEdits: 0, charRef: 19 },
  },
  {
    name: "unequal lengths long hyp",
    ref: "one two",
    hyp: "one two three four five six",
    normRef: "one two",
    normHyp: "one two three four five six",
    tonelessRef: "one two",
    counts: { wordEdits: 4, wordRef: 2, charEdits: 20, charRef: 7 },
  },
  {
    name: "unequal lengths long ref",
    ref: "one two three four five six",
    hyp: "one six",
    normRef: "one two three four five six",
    normHyp: "one six",
    tonelessRef: "one two three four five six",
    counts: { wordEdits: 4, wordRef: 6, charEdits: 20, charRef: 27 },
  },
  {
    name: "dotted capital I",
    ref: "\u0130stanbul-like \u0130",
    hyp: "i\u0307stanbul like i",
    normRef: "i\u0307stanbul like i\u0307",
    normHyp: "i\u0307stanbul like i",
    tonelessRef: "i\u0307stanbul like i\u0307",
    counts: { wordEdits: 1, wordRef: 3, charEdits: 1, charRef: 17 },
  },
  {
    name: "final sigma",
    ref: "\u039f\u0394\u039f\u03a3 \u03a3",
    hyp: "\u03bf\u03b4\u03bf\u03c2 \u03c3",
    normRef: "\u03bf\u03b4\u03bf\u03c2 \u03c3",
    normHyp: "\u03bf\u03b4\u03bf\u03c2 \u03c3",
    tonelessRef: "\u03bf\u03b4\u03bf\u03c2 \u03c3",
    counts: { wordEdits: 0, wordRef: 2, charEdits: 0, charRef: 6 },
  },
  {
    name: "full stop between words",
    ref: "a.b,c",
    hyp: "a b c",
    normRef: "a b c",
    normHyp: "a b c",
    tonelessRef: "a b c",
    counts: { wordEdits: 0, wordRef: 3, charEdits: 0, charRef: 5 },
  },
  {
    name: "ligature fi nfc",
    ref: "\ufb01ne \u212b",
    hyp: "fine \u00e5",
    normRef: "\ufb01ne \u00e5",
    normHyp: "fine \u00e5",
    tonelessRef: "\ufb01ne \u00e5",
    counts: { wordEdits: 1, wordRef: 2, charEdits: 2, charRef: 5 },
  },
];

describe("score port matches the Python scorer", () => {
  it("pins enough cases", () => {
    expect(CASES.length).toBeGreaterThanOrEqual(25);
  });

  describe.each(CASES)("$name", (c) => {
    it("normalises the reference and the hypothesis", () => {
      expect(normalise(c.ref)).toBe(c.normRef);
      expect(normalise(c.hyp)).toBe(c.normHyp);
    });

    it("removes tone marks after normalising", () => {
      expect(normaliseToneless(c.ref)).toBe(c.tonelessRef);
    });

    it("counts edits for the normalised pair", () => {
      expect(clipCounts(c.normRef, c.normHyp)).toEqual(c.counts);
    });
  });
});

interface FoldedCase {
  name: string;
  ref: string;
  hyp: string;
  foldedRef: string;
  foldedHyp: string;
  /** Word edits of the strict form, which the fold must not replace. */
  strictWordEdits: number;
  counts: ClipCounts;
}

// From normalise_folded in eval/bakeoff/normalise.py, by the rule above.
const FOLDED: FoldedCase[] = [
  {
    name: "hooked letters",
    ref: "\u018aan \u0199asa ya ga \u0253arawo, \u01b3ar uwa!",
    hyp: "Dan kasa ya ga barawo yar uwa",
    foldedRef: "dan kasa ya ga barawo yar uwa",
    foldedHyp: "dan kasa ya ga barawo yar uwa",
    strictWordEdits: 4,
    counts: { wordEdits: 0, wordRef: 7, charEdits: 0, charRef: 29 },
  },
  {
    name: "glottal y digraph",
    ref: "\u01b4an sanda sun zo",
    hyp: "\u02bcyan sanda sun zo",
    foldedRef: "yan sanda sun zo",
    foldedHyp: "yan sanda sun zo",
    strictWordEdits: 1,
    counts: { wordEdits: 0, wordRef: 4, charEdits: 0, charRef: 16 },
  },
  {
    name: "apostrophe in a word",
    ref: "Ma\u2019aikata sun iso",
    hyp: "maaikata sun iso",
    foldedRef: "maaikata sun iso",
    foldedHyp: "maaikata sun iso",
    strictWordEdits: 1,
    counts: { wordEdits: 0, wordRef: 3, charEdits: 0, charRef: 16 },
  },
  {
    name: "tone and length marks",
    ref: "b\u00e0bb\u00e1 s\u00e2",
    hyp: "babba sa",
    foldedRef: "babba sa",
    foldedHyp: "babba sa",
    strictWordEdits: 2,
    counts: { wordEdits: 0, wordRef: 2, charEdits: 0, charRef: 8 },
  },
  {
    name: "decomposed marks",
    ref: "ba\u0300bba\u0301 k\u0323asa",
    hyp: "babba kasa",
    foldedRef: "babba kasa",
    foldedHyp: "babba kasa",
    strictWordEdits: 2,
    counts: { wordEdits: 0, wordRef: 2, charEdits: 0, charRef: 10 },
  },
  {
    name: "capital hooked letters",
    ref: "\u018aAKI \u0198OFA \u0181ERA",
    hyp: "daki kofa bera",
    foldedRef: "daki kofa bera",
    foldedHyp: "daki kofa bera",
    strictWordEdits: 3,
    counts: { wordEdits: 0, wordRef: 3, charEdits: 0, charRef: 14 },
  },
  {
    name: "a real error stays",
    ref: "\u0199ofar \u0257akin za\u0253e",
    hyp: "kofa dakin zabe",
    foldedRef: "kofar dakin zabe",
    foldedHyp: "kofa dakin zabe",
    strictWordEdits: 3,
    counts: { wordEdits: 1, wordRef: 3, charEdits: 1, charRef: 16 },
  },
];

describe("the marks-folded form matches the Python scorer", () => {
  it.each(FOLDED)("$name", (c) => {
    expect(normaliseFolded(c.ref)).toBe(c.foldedRef);
    expect(normaliseFolded(c.hyp)).toBe(c.foldedHyp);
    expect(clipCounts(c.foldedRef, c.foldedHyp)).toEqual(c.counts);
    expect(clipCounts(normalise(c.ref), normalise(c.hyp)).wordEdits).toBe(
      c.strictWordEdits,
    );
  });
});

describe("small helpers", () => {
  it("editDistance handles empty and swapped inputs", () => {
    expect(editDistance([], [])).toBe(0);
    expect(editDistance(["a", "b"], [])).toBe(2);
    expect(editDistance([], ["a", "b"])).toBe(2);
    expect(editDistance(["a", "b", "c"], ["a", "x", "c"])).toBe(1);
  });

  it("stripToneMarks keeps underdots", () => {
    expect(stripToneMarks("\u1ECD\u0300")).toBe("\u1ECD");
  });

  it("rate is zero without a reference", () => {
    expect(rate(3, 0)).toBe(0);
    expect(rate(1, 4)).toBe(0.25);
  });
});
