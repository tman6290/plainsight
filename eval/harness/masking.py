"""Name masking: precision and recall of `maskNames` (apps/api/src/services/masking.ts).

Cases: `eval/data/masking_cases.csv`, synthetic reports with fictional names
marked `[[like this]]`. The suite strips the marks, runs the shipped TypeScript
function through Node, lines the masked text up with the original word by
word, and counts:

- word precision: masked words that were name words, over all masked words;
- word recall: name words masked, over all name words;
- name recall: names with every word masked, over all names;
- false alarms: cases with no name in which something was masked.

Intervals come from a seeded bootstrap over cases, since words in one case
are not independent. Test-set rows marked `mentions_person` need hand-marked
names to be scored, which the manifest does not hold; they are counted only.
"""

from __future__ import annotations

import csv
import difflib
import json
import re
import shutil
import subprocess
import time
from collections import defaultdict
from collections.abc import Sequence
from typing import Any

from . import manifest
from .common import DATA, ROOT, Run, bootstrap, interval_or_none, wilson, write_result

GOLD = re.compile(r"\[\[(.+?)\]\]")
WORD = re.compile(r"\[name\]|[\w'’-]+", re.UNICODE)


def parse(marked: str) -> tuple[str, list[tuple[int, int]]]:
    """Plain text and the character spans of each marked name."""
    plain = []
    spans = []
    cursor = 0
    length = 0
    for match in GOLD.finditer(marked):
        before = marked[cursor : match.start()]
        plain.append(before)
        length += len(before)
        name = match.group(1)
        spans.append((length, length + len(name)))
        plain.append(name)
        length += len(name)
        cursor = match.end()
    plain.append(marked[cursor:])
    return "".join(plain), spans


def words_with_spans(text: str) -> list[tuple[str, int, int]]:
    return [(m.group(0), m.start(), m.end()) for m in WORD.finditer(text)]


def masked_word_flags(original: str, masked: str) -> list[bool]:
    """Which words of `original` were replaced in `masked`."""
    a = [w for w, _, _ in words_with_spans(original)]
    b = [w for w, _, _ in words_with_spans(masked)]
    flags = [False] * len(a)
    matcher = difflib.SequenceMatcher(a=a, b=b, autojunk=False)
    for tag, i1, i2, j1, j2 in matcher.get_opcodes():
        if tag in ("replace", "delete") and "[name]" in b[j1:j2]:
            for i in range(i1, i2):
                flags[i] = True
        elif tag == "replace":
            # A name joined to a suffix ("Odinaka's" became "[name]'s").
            for i in range(i1, i2):
                flags[i] = any("[name]" in w for w in b[j1:j2])
    return flags


def score_case(marked: str, masked: str) -> dict[str, Any]:
    plain, spans = parse(marked)
    words = words_with_spans(plain)
    flags = masked_word_flags(plain, masked)
    gold = [any(start < e and end > s for s, e in spans) for _, start, end in words]
    names = []
    for s, e in spans:
        idx = [i for i, (_, start, end) in enumerate(words) if start < e and end > s]
        names.append(all(flags[i] for i in idx))
    return {
        "masked_words": sum(flags),
        "true_masked": sum(f and g for f, g in zip(flags, gold, strict=True)),
        "name_words": sum(gold),
        "names": len(spans),
        "names_masked": sum(names),
    }


def _ratio(cases: Sequence[dict[str, Any]], num: str, den: str) -> float | None:
    d = sum(c[den] for c in cases)
    return None if d == 0 else sum(c[num] for c in cases) / d


def ratio_interval(
    items: Sequence[dict[str, Any]], num: str, den: str, rng: Any
) -> dict[str, Any] | None:
    """Bootstrap over cases; at 0% or 100% the bootstrap collapses, so Wilson on the pooled counts."""
    hits = sum(c[num] for c in items)
    total = sum(c[den] for c in items)
    if total == 0:
        return None
    if hits in (0, total):
        return interval_or_none(wilson(hits, total))
    return interval_or_none(bootstrap(items, lambda s: _ratio(s, num, den), rng))


def mask(texts: list[str]) -> list[str]:
    node = shutil.which("node")
    if node is None:
        raise RuntimeError("node is not on PATH")
    out = subprocess.run(
        [node, str(ROOT / "eval" / "harness" / "mask_cli.ts")],
        input=json.dumps(texts),
        capture_output=True,
        text=True,
        encoding="utf-8",
        check=True,
    ).stdout
    return [item["text"] for item in json.loads(out)]


def run(run_: Run, rows: list[manifest.Row]) -> dict[str, Any]:
    started = time.perf_counter()
    with (DATA / "masking_cases.csv").open(encoding="utf-8", newline="") as handle:
        source = list(csv.DictReader(handle))
    plains = [parse(c["text"])[0] for c in source]
    masked = mask(plains)
    cases = []
    for c, plain, out in zip(source, plains, masked, strict=True):
        counts = score_case(c["text"], out)
        cases.append(
            {
                "id": c["id"],
                "language": c["language"],
                "pattern": c["pattern"],
                "input": plain,
                "masked": out,
                **counts,
            }
        )

    def table(group: str) -> list[dict[str, Any]]:
        groups: dict[str, list[dict[str, Any]]] = defaultdict(list)
        for c in cases:
            groups["all" if group == "all" else c[group]].append(c)
        rows_out = []
        for key in sorted(groups, key=lambda k: (k != "all", k)):
            items = groups[key]
            rng = run_.rng(f"masking:{group}:{key}")
            negatives = [c for c in items if c["names"] == 0]
            rows_out.append(
                {
                    group: key,
                    "cases": len(items),
                    "names": sum(c["names"] for c in items),
                    "word_precision": ratio_interval(
                        items, "true_masked", "masked_words", rng
                    ),
                    "word_recall": ratio_interval(
                        items, "true_masked", "name_words", rng
                    ),
                    "name_recall": ratio_interval(items, "names_masked", "names", rng),
                    "cases_without_names": len(negatives),
                    "false_alarms": sum(1 for c in negatives if c["masked_words"] > 0),
                }
            )
        return rows_out

    data = {
        "cases_file": "eval/data/masking_cases.csv",
        "by_pattern": table("pattern"),
        "by_language": table("language"),
        "overall": table("all")[0],
        "cases": cases,
        "testset_rows_mentioning_a_person": sum(r.mentions_person for r in rows),
    }
    return write_result(
        "masking",
        run_,
        status="ok",
        models=[
            {
                "stage": "masking",
                "model_id": "apps/api/src/services/masking.ts",
                "model_version": run_.commit,
            }
        ],
        data=data,
        seconds=time.perf_counter() - started,
    )
