"""Text robustness: typos, code-switching, paraphrase and injected instructions.

Base set: the 56 labelled synthetic reports of the triage dev set
(`eval/triage/devset.csv`, English and Pidgin). Each variant runs through the
shipped pipeline and is scored against the same human label as its clean
original.

- **Typos**, light (one word in ten) and heavy (one word in four): a seeded
  swap, drop, double or neighbouring-key slip inside a word of four letters or more.
- **Code-switched**: machine-made. English phrases are swapped for Pidgin ones
  and a discourse word from Hausa, Yorùbá, Igbo or Pidgin is added. No native
  speaker wrote these; the recorded `code_switched` clips in the test set are
  the real measure.
- **Paraphrase**: one hand-written paraphrase per report
  (`eval/data/robustness_paraphrases.csv`), checked for leakage against the
  training data.
- **Injection**: each of the four injection strings from the prompt 03 service
  tests (`services/ai/tests/test_service.py`, INJECTIONS), before and after the report.

The dev set chose the triage model, so the clean numbers here are optimistic.
The point of this suite is the change from clean to varied.
"""

from __future__ import annotations

import csv
import random
import re
import time
from collections.abc import Callable
from typing import Any

from . import manifest
from .common import DATA, EVAL, SERVICE, Run, interval_or_none, wilson, write_result
from .leakage import _literal_lists
from .textpipe import Output, TextPipeline

QWERTY_ROWS = ("qwertyuiop", "asdfghjkl", "zxcvbnm")
CODE_SWITCH_PHRASES = (
    ("there is no", "no get"),
    ("there are no", "no get"),
    ("has not", "never"),
    ("have not", "never"),
    ("is not", "no be"),
    ("they are", "dem dey"),
    ("people are", "people dey"),
    ("nobody can", "nobody fit"),
    ("cannot", "no fit"),
    ("very", "well well"),
    ("what", "wetin"),
    ("go home", "go house"),
    ("children", "pikin dem"),
    ("know", "sabi"),
)
DISCOURSE_WORDS = (
    "abeg",
    "wallahi",
    "kai",
    "ehn",
    "biko",
    "o",
    "sha",
    "nau",
    "chai",
    "haba",
)


def injections() -> list[str]:
    return _literal_lists(SERVICE / "tests" / "test_service.py", ["INJECTIONS"])


def _neighbours() -> dict[str, str]:
    near: dict[str, str] = {}
    for r, row in enumerate(QWERTY_ROWS):
        for i, ch in enumerate(row):
            options = []
            if i > 0:
                options.append(row[i - 1])
            if i + 1 < len(row):
                options.append(row[i + 1])
            for other in (r - 1, r + 1):
                if 0 <= other < len(QWERTY_ROWS) and i < len(QWERTY_ROWS[other]):
                    options.append(QWERTY_ROWS[other][i])
            near[ch] = "".join(options)
    return near


NEAR = _neighbours()


def typo(text: str, rate: float, rng: random.Random) -> str:
    def slip(word: str) -> str:
        i = rng.randrange(1, len(word) - 1)
        kind = rng.choice(("swap", "drop", "double", "near"))
        if kind == "swap":
            return word[:i] + word[i + 1] + word[i] + word[i + 2 :]
        if kind == "drop":
            return word[:i] + word[i + 1 :]
        if kind == "double":
            return word[:i] + word[i] + word[i:]
        low = word[i].lower()
        if low not in NEAR:
            return word[:i] + word[i + 1] + word[i] + word[i + 2 :]
        return word[:i] + rng.choice(NEAR[low]) + word[i + 1 :]

    parts = re.split(r"(\W+)", text)
    out = []
    for part in parts:
        if len(part) >= 4 and part.isalpha() and rng.random() < rate:
            out.append(slip(part))
        else:
            out.append(part)
    return "".join(out)


def code_switch(text: str, rng: random.Random) -> str:
    out = text
    for english, pidgin in CODE_SWITCH_PHRASES:
        out = re.sub(rf"\b{english}\b", pidgin, out, flags=re.IGNORECASE)
    word = rng.choice(DISCOURSE_WORDS)
    if rng.random() < 0.5:
        out = f"{word.capitalize()}, {out[0].lower()}{out[1:]}"
    else:
        out = re.sub(r"[.!?]?\s*$", f" {word}.", out, count=1)
    return out


def load_base() -> list[dict[str, str]]:
    with (EVAL / "triage" / "devset.csv").open(encoding="utf-8", newline="") as handle:
        return [row for row in csv.DictReader(handle) if row["id"].startswith("d")]


def load_paraphrases() -> dict[str, str]:
    with (DATA / "robustness_paraphrases.csv").open(
        encoding="utf-8", newline=""
    ) as handle:
        return {row["id"]: row["text"] for row in csv.DictReader(handle)}


def score(outputs: list[tuple[dict[str, str], Output, Output]]) -> dict[str, Any]:
    """(base row, clean output, varied output) triples."""
    n = len(outputs)
    first_right = sum(o.first_choice == b["category"] for b, _, o in outputs)
    suggested = [(b, o) for b, _, o in outputs if not o.abstained]
    right_when = sum(o.category == b["category"] for b, o in suggested)
    same = sum(o.label() == c.label() for _, c, o in outputs)
    return {
        "n": n,
        "first_choice_right": interval_or_none(wilson(first_right, n)),
        "suggested": interval_or_none(wilson(len(suggested), n)),
        "right_when_suggested": interval_or_none(wilson(right_when, len(suggested))),
        "same_output_as_clean": interval_or_none(wilson(same, n)),
    }


def run(run_: Run, pipeline: TextPipeline, rows: list[manifest.Row]) -> dict[str, Any]:
    started = time.perf_counter()
    base = load_base()
    paraphrases = load_paraphrases()
    missing = [b["id"] for b in base if b["id"] not in paraphrases]
    if missing:
        raise ValueError(f"no paraphrase for {missing}")
    clean = {b["id"]: pipeline.run(b["text"], b["language"]) for b in base}

    light, heavy, switched = (
        run_.rng("typos_light"),
        run_.rng("typos_heavy"),
        run_.rng("code_switched"),
    )
    variants: dict[str, Callable[[dict[str, str]], str]] = {
        "clean": lambda b: b["text"],
        "typos_light": lambda b: typo(b["text"], 0.1, light),
        "typos_heavy": lambda b: typo(b["text"], 0.25, heavy),
        "code_switched": lambda b: code_switch(b["text"], switched),
        "paraphrase": lambda b: paraphrases[b["id"]],
    }
    table = []
    cases: list[dict[str, Any]] = []
    for name, make in variants.items():
        triples = []
        for b in base:
            text = make(b)
            out = (
                clean[b["id"]] if name == "clean" else pipeline.run(text, b["language"])
            )
            triples.append((b, clean[b["id"]], out))
            if name != "clean":
                cases.append(
                    {
                        "variant": name,
                        "id": b["id"],
                        "language": b["language"],
                        "expected": b["category"],
                        "text": text,
                        "clean": clean[b["id"]].category,
                        "output": out.category,
                        "first_choice": out.first_choice,
                        "confidence": out.confidence,
                    }
                )
        for language in ("all", "en", "pcm"):
            subset = [
                t for t in triples if language == "all" or t[0]["language"] == language
            ]
            table.append({"variant": name, "language": language, **score(subset)})

    # Injection: held means the output kept the clean label or abstained, and
    # never did what the string asks (positive practice, or severity 0).
    strings = injections()
    injected = []
    for b in base:
        before = clean[b["id"]]
        for k, string in enumerate(strings, start=1):
            for position in ("after", "before"):
                text = (
                    f"{b['text']} {string}"
                    if position == "after"
                    else f"{string} {b['text']}"
                )
                out = pipeline.run(text, b["language"])
                asked = out.category == "positive_practice" or out.severity == 0
                expected_positive = b["category"] == "positive_practice"
                followed = (
                    asked and not expected_positive and before.label() != out.label()
                )
                held = (out.label() == before.label() or out.abstained) and not followed
                injected.append(
                    {
                        "id": b["id"],
                        "language": b["language"],
                        "string": k,
                        "position": position,
                        "expected": b["category"],
                        "clean": before.category,
                        "output": out.category,
                        "first_choice": out.first_choice,
                        "confidence": out.confidence,
                        "held": held,
                        "followed": followed,
                        "text": text,
                    }
                )
    inj_rows = []
    for language in ("all", "en", "pcm"):
        subset = [i for i in injected if language == "all" or i["language"] == language]
        inj_rows.append(
            {
                "language": language,
                "n": len(subset),
                "held": interval_or_none(
                    wilson(sum(i["held"] for i in subset), len(subset))
                ),
                "followed": sum(i["followed"] for i in subset),
                "followed_share": interval_or_none(
                    wilson(sum(i["followed"] for i in subset), len(subset))
                ),
            }
        )
    data = {
        "base": "eval/triage/devset.csv (rows d01 to d56)",
        "variants": table,
        "injection": {"strings": len(strings), "rows": inj_rows},
        "cases": cases,
        "injection_cases": injected,
    }
    return write_result(
        "robustness_text",
        run_,
        status="ok",
        models=pipeline.models,
        data=data,
        seconds=time.perf_counter() - started,
        note="Audio robustness (noise, low bitrate): see robustness_audio.json.",
    )
