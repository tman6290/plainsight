"""Text normalisation for scoring speech transcripts.

Rules (prompts/02-speech-bakeoff.md, step 3):

- Unicode NFC, lower case, punctuation and symbols stripped, whitespace collapsed.
- Hausa hooked letters (ɓ ɗ ƙ ƴ) and Igbo dotted letters (ị ọ ụ ṅ) stay.
- An apostrophe inside a word stays: Hausa writes the glottal stop with it
  (sana'a, 'yan), and English and Pidgin write contractions with it.
- Yorùbá gets a second form with tone marks removed. The underdot of ẹ, ọ and ṣ
  is part of the letter and stays.
- Hausa gets a second form with all marks folded: hooked letters become plain
  letters, every diacritic goes and apostrophes go. Writers and models mix ƙ
  with k, and ƴ with 'y, so this form shows how much of the error is spelling.
  The strict form stays the main score.

The same function scores each model, so a rule that helps one model helps all.
Digits stay as written: "5" and "five" count as different words. RESULTS.md
states that limit.
"""

from __future__ import annotations

import unicodedata

# Characters that different keyboards use for the apostrophe or the glottal stop.
_APOSTROPHES = {
    "’",  # right single quotation mark
    "‘",  # left single quotation mark
    "ʼ",  # modifier letter apostrophe
    "ʻ",  # modifier letter turned comma
    "`",  # grave accent used as a quote
    "´",  # acute accent used as a quote
}

# Combining marks that write Yorùbá tone: grave (low), acute (high), macron and
# vertical line above (mid, rarely written), circumflex and caron (contours).
_TONE_MARKS = {"̀", "́", "̄", "̍", "̂", "̌"}


# Hausa hooked letters and the plain letter each one folds to. Unicode does not
# decompose them, so NFD alone leaves them in place.
_HOOKED = str.maketrans({"ɓ": "b", "ɗ": "d", "ƙ": "k", "ƴ": "y"})


def normalise(text: str) -> str:
    """Return the form of `text` that the scorer compares."""
    text = unicodedata.normalize("NFC", text)
    for mark in _APOSTROPHES:
        text = text.replace(mark, "'")
    text = text.lower()
    # Lower-casing can leave a decomposed sequence (for example from "İ").
    text = unicodedata.normalize("NFC", text)

    out: list[str] = []
    for ch in text:
        if ch == "'":
            out.append(ch)
            continue
        category = unicodedata.category(ch)
        if category[0] in ("P", "S", "Z", "C"):
            # Punctuation, symbols, separators and control characters split words.
            out.append(" ")
        else:
            out.append(ch)

    words = []
    for word in "".join(out).split():
        # Keep an apostrophe that touches a letter or digit on at least one side
        # inside the word; drop quote marks that wrap a word.
        word = _trim_quotes(word)
        if word:
            words.append(word)
    return " ".join(words)


def _trim_quotes(word: str) -> str:
    """Drop apostrophes used as quotation marks around a word.

    A leading apostrophe stays when the word is Hausa-style ('yan, 'ya): one
    apostrophe followed by a letter, with no closing apostrophe. A trailing
    apostrophe is dropped.
    """
    if word.strip("'") == "":
        return ""
    quoted = word.startswith("'") and word.endswith("'")
    word = word.rstrip("'")
    if quoted:
        word = word.lstrip("'")
    else:
        # Collapse a run of leading apostrophes to one.
        stripped = word.lstrip("'")
        if len(stripped) != len(word):
            word = "'" + stripped
    return word


def strip_tone_marks(text: str) -> str:
    """Remove tone diacritics and keep underdots. Used for the second Yorùbá score."""
    decomposed = unicodedata.normalize("NFD", text)
    kept = "".join(ch for ch in decomposed if ch not in _TONE_MARKS)
    return unicodedata.normalize("NFC", kept)


def normalise_toneless(text: str) -> str:
    """`normalise`, then tone marks removed."""
    return strip_tone_marks(normalise(text))


def fold_marks(text: str) -> str:
    """Fold hooked letters, then remove every diacritic and apostrophe.

    Expects text that went through `normalise`: lower case, one apostrophe form.
    """
    decomposed = unicodedata.normalize("NFD", text.translate(_HOOKED))
    kept = "".join(ch for ch in decomposed if ch != "'" and unicodedata.category(ch) != "Mn")
    return unicodedata.normalize("NFC", kept)


def normalise_folded(text: str) -> str:
    """`normalise`, then all marks folded. Used for the second Hausa score."""
    return fold_marks(normalise(text))
