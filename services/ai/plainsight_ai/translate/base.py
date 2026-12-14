"""The interface each translator sits behind."""

from __future__ import annotations

import re
from dataclasses import dataclass
from difflib import SequenceMatcher
from typing import Protocol


@dataclass(frozen=True)
class Translation:
    text: str
    model_id: str
    model_version: str


class Translator(Protocol):
    def load(self) -> None: ...

    def loaded_models(self) -> list[dict[str, str]]:
        """Model id and version of each model in memory, for the health route."""
        ...

    def translate(self, text: str, source_language: str) -> Translation | None:
        """Return English, or None when this translator does not handle the language.

        None means "pass the original through": the triage stage reads the
        source text as it stands.
        """
        ...


class NoTranslator:
    """Translates nothing. Each language passes through."""

    def load(self) -> None:
        return None

    def loaded_models(self) -> list[dict[str, str]]:
        return []

    def translate(self, text: str, source_language: str) -> Translation | None:
        return None


_WORD = re.compile(r"[^\W_]+")
_NUMBER = re.compile(r"\d+")
_LOOP_NGRAM = 3
_LOOP_REPEATS = 3
# At this share of source words in the output, the "English" is the source
# with a few words changed. Sound translations of the team's first clips
# carried 5% to 13% over; outputs that were not translations, 44% to 95%.
_UNTRANSLATED_SHARE = 0.4
# Under this many words, a place name and a number can reach the share alone.
_UNTRANSLATED_MIN_WORDS = 5


def _words(text: str) -> list[str]:
    return _WORD.findall(text.lower())


def looks_looped(text: str) -> bool:
    """True when one three-word run returns three times or more.

    A speech or translation model that loses the thread repeats itself. An
    observer who repeats a phrase for emphasis says it twice in a short
    report, and three words rarely return three times by chance.
    """
    words = _words(text)
    counts: dict[tuple[str, ...], int] = {}
    for start in range(len(words) - _LOOP_NGRAM + 1):
        run = tuple(words[start : start + _LOOP_NGRAM])
        counts[run] = counts.get(run, 0) + 1
        if counts[run] >= _LOOP_REPEATS:
            return True
    return False


def is_echo(source: str, english: str) -> bool:
    """True when the "translation" is the source handed back, give or take a letter."""
    left, right = " ".join(_words(source)), " ".join(_words(english))
    if not left or not right:
        return False
    return left == right or SequenceMatcher(None, left, right).ratio() > 0.9


def translation_fault(source: str, english: str) -> str | None:
    """Name what is wrong with a translation, or return None when it passes.

    The checks cover the ways MADLAD-400 failed on unreadable input (1 and
    6 Dec 2026): it looped, it wrote far more than it was given, it invented
    numbers, and it handed most of the source back untranslated. A pass does
    not prove the translation right.
    """
    if looks_looped(english):
        return "looped"
    if len(english) > 2.5 * len(source) + 50:
        return "too_long"
    given = set(_NUMBER.findall(source))
    invented = [number for number in _NUMBER.findall(english) if number not in given]
    if len(invented) >= 3:
        return "invented_numbers"
    # Numbers are left out: a translation keeps them as they are.
    carried = set(_words(source))
    written = [word for word in _words(english) if not word.isdigit()]
    if len(written) >= _UNTRANSLATED_MIN_WORDS:
        kept = sum(1 for word in written if word in carried)
        if kept >= _UNTRANSLATED_SHARE * len(written):
            return "untranslated"
    return None
