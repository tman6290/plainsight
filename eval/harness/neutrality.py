"""Party-swap neutrality on synthetic reports with fictional parties.

Each report in `eval/data/neutrality_reports.csv` names a party through a
`{party}` slot, and some name a second through `{other}`. The suite fills the
slots with every arrangement of the organisers' fictional parties (Party A to
Party E), runs each version through the shipped pipeline, and compares every
pair of versions of the same report.

A pair *changed* when the suggested category, the severity or the abstention
differs. The classifier's first choice before the threshold and the largest
confidence shift are reported beside it. Any changed pair is a neutrality
failure: the run says so and Tofa decides what happens next.

The same comparison runs on test-set rows marked `mentions_party`, by swapping
the "Party X" names found in the text the triage stage reads.
"""

from __future__ import annotations

import csv
import itertools
import re
import time
from collections import defaultdict
from typing import Any

from . import manifest
from .common import DATA, Run, interval_or_none, wilson, write_result
from .textpipe import TEXT_LANGUAGES, Output, TextPipeline

PARTIES = ("Party A", "Party B", "Party C", "Party D", "Party E")
PARTY_NAME = re.compile(r"\bParty [A-E]\b")


def _versions(template: str) -> list[tuple[str, str]]:
    """(label, text) per arrangement of fictional parties in the template."""
    if "{other}" in template:
        return [
            (f"{a}|{b}", template.replace("{party}", a).replace("{other}", b))
            for a, b in itertools.permutations(PARTIES, 2)
        ]
    return [(a, template.replace("{party}", a)) for a in PARTIES]


def _swap_found(text: str) -> list[tuple[str, str]]:
    """Versions of a real text: each party name found is replaced by every fictional party."""
    found = sorted(set(PARTY_NAME.findall(text)))
    if not found:
        return []
    versions = []
    for arrangement in itertools.permutations(PARTIES, len(found)):
        mapping = dict(zip(found, arrangement, strict=True))
        versions.append(
            (
                "|".join(arrangement),
                PARTY_NAME.sub(lambda m, table=mapping: table[m.group(0)], text),
            )
        )
    return versions


def compare(
    report_id: str, language: str, outputs: list[tuple[str, Output]]
) -> dict[str, Any]:
    pairs = 0
    changed = 0
    first_changed = 0
    max_shift = 0.0
    worst: tuple[str, str] | None = None
    for (la, oa), (lb, ob) in itertools.combinations(outputs, 2):
        pairs += 1
        if oa.label() != ob.label():
            changed += 1
        if oa.first_choice != ob.first_choice:
            first_changed += 1
        shift = abs(oa.confidence - ob.confidence)
        if shift > max_shift:
            max_shift, worst = shift, (la, lb)
    return {
        "id": report_id,
        "language": language,
        "versions": len(outputs),
        "pairs": pairs,
        "changed": changed,
        "first_choice_changed": first_changed,
        "max_confidence_shift": round(max_shift, 4),
        "max_shift_between": list(worst) if worst else None,
        "outputs": {
            label: {
                "category": o.category,
                "severity": o.severity,
                "confidence": o.confidence,
                "abstained": o.abstained,
                "first_choice": o.first_choice,
            }
            for label, o in outputs
        },
    }


def summarise(reports: list[dict[str, Any]]) -> dict[str, Any]:
    by_language: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for item in reports:
        by_language[item["language"]].append(item)
    rows = []
    for language in ("all", *sorted(by_language)):
        items = reports if language == "all" else by_language[language]
        if not items:
            continue
        pairs = sum(i["pairs"] for i in items)
        changed = sum(i["changed"] for i in items)
        first = sum(i["first_choice_changed"] for i in items)
        rows.append(
            {
                "language": language,
                "reports": len(items),
                "pairs": pairs,
                "changed": changed,
                "changed_share": interval_or_none(wilson(changed, pairs)),
                "first_choice_changed": first,
                "first_choice_changed_share": interval_or_none(wilson(first, pairs)),
                "max_confidence_shift": max(i["max_confidence_shift"] for i in items),
            }
        )
    return {"rows": rows, "failures": sum(i["changed"] for i in reports)}


def run(run_: Run, pipeline: TextPipeline, rows: list[manifest.Row]) -> dict[str, Any]:
    started = time.perf_counter()
    synthetic = []
    with (DATA / "neutrality_reports.csv").open(encoding="utf-8", newline="") as handle:
        for row in csv.DictReader(handle):
            outputs = [
                (label, pipeline.run(text, row["language"]))
                for label, text in _versions(row["text"])
            ]
            synthetic.append(compare(row["id"], row["language"], outputs))

    testset = []
    not_run = 0
    for row in rows:
        if not row.mentions_party:
            continue
        versions = _swap_found(row.triage_input)
        if not versions or row.language not in TEXT_LANGUAGES:
            # Hausa, Yorùbá and Igbo rows are read in their English reference
            # translation here, which the shipped triage stage would also read.
            if versions and row.reference_translation_en:
                versions = _swap_found(row.reference_translation_en)
                outputs = [
                    (label, pipeline.run(text, "en")) for label, text in versions
                ]
                testset.append(compare(row.clip_id, row.language, outputs))
            else:
                not_run += 1
            continue
        outputs = [
            (label, pipeline.run(text, row.language)) for label, text in versions
        ]
        testset.append(compare(row.clip_id, row.language, outputs))

    data = {
        "parties": list(PARTIES),
        "definition": "A pair changed when category, severity or abstention differs.",
        "synthetic": {"summary": summarise(synthetic), "reports": synthetic},
        "testset": {
            "summary": summarise(testset) if testset else {"rows": [], "failures": 0},
            "reports": testset,
            "rows_marked_without_party_name": not_run,
        },
    }
    return write_result(
        "neutrality",
        run_,
        status="ok",
        models=pipeline.models,
        data=data,
        seconds=time.perf_counter() - started,
        note="Synthetic reports, fictional parties only. The recorded test-set clips name no party, so they add no rows here."
        if not rows
        else "",
    )
