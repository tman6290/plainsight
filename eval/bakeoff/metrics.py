"""Word and character error rates with bootstrap confidence intervals.

No third-party dependency: the edit distance is a plain dynamic programme, so a
reader can check it. Rates are corpus-level: total edits over total reference
length, the usual convention for WER.
"""

from __future__ import annotations

import random
from collections.abc import Sequence
from dataclasses import dataclass


def edit_distance(ref: Sequence[str], hyp: Sequence[str]) -> int:
    """Levenshtein distance between two token sequences."""
    if len(ref) < len(hyp):
        ref, hyp = hyp, ref
    previous = list(range(len(hyp) + 1))
    for i, r in enumerate(ref, start=1):
        current = [i]
        for j, h in enumerate(hyp, start=1):
            cost = 0 if r == h else 1
            current.append(min(previous[j] + 1, current[j - 1] + 1, previous[j - 1] + cost))
        previous = current
    return previous[-1]


@dataclass(frozen=True)
class ClipCounts:
    """Edits and reference lengths for one clip."""

    word_edits: int
    word_ref: int
    char_edits: int
    char_ref: int


def clip_counts(ref: str, hyp: str) -> ClipCounts:
    """Count edits for one normalised reference and hypothesis.

    Characters include the single spaces between words, so a wrong word break
    costs one character edit.
    """
    ref_words, hyp_words = ref.split(), hyp.split()
    return ClipCounts(
        word_edits=edit_distance(ref_words, hyp_words),
        word_ref=len(ref_words),
        char_edits=edit_distance(list(ref), list(hyp)),
        char_ref=len(ref),
    )


def rate(edits: int, length: int) -> float:
    return edits / length if length else 0.0


@dataclass(frozen=True)
class Score:
    value: float
    low: float
    high: float


def bootstrap(
    pairs: Sequence[tuple[int, int]], *, resamples: int = 1000, seed: int = 20261130
) -> Score:
    """Corpus-level rate with a 95% percentile bootstrap interval.

    `pairs` holds (edits, reference length) per clip. Each resample draws
    len(pairs) clips with replacement and recomputes the corpus-level rate.
    """
    total_edits = sum(e for e, _ in pairs)
    total_ref = sum(n for _, n in pairs)
    value = rate(total_edits, total_ref)
    if not pairs:
        return Score(0.0, 0.0, 0.0)
    rng = random.Random(seed)
    n = len(pairs)
    samples: list[float] = []
    for _ in range(resamples):
        edits = 0
        length = 0
        for _ in range(n):
            e, r = pairs[rng.randrange(n)]
            edits += e
            length += r
        samples.append(rate(edits, length))
    samples.sort()
    low = samples[int(0.025 * resamples)]
    high = samples[min(resamples - 1, int(0.975 * resamples))]
    return Score(value, low, high)
