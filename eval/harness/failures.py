"""`eval/results/failures.md`: the ten worst cases per suite, generated.

Input, expected output, actual output and a one-line guess at the cause.
Test-set words appear only for typed rows or clips whose speaker agreed to
publication; other rows show the clip id alone. Bunmi picks the cases for the
submission and writes what the team tried.
"""

from __future__ import annotations

from typing import Any

from . import common
from .common import read_result

LIMIT = 10


def _cell(value: object) -> str:
    text = "" if value is None else str(value)
    return text.replace("|", "\\|").replace("\n", " ")


def _table(head: list[str], rows: list[list[object]]) -> list[str]:
    out = [
        "| " + " | ".join(head) + " |",
        "| " + " | ".join("---" for _ in head) + " |",
    ]
    out += ["| " + " | ".join(_cell(c) for c in r) + " |" for r in rows]
    return out


def _robustness(doc: dict[str, Any]) -> list[str]:
    cases = [c for c in doc["data"]["cases"] if c["output"] != c["clean"]]
    # Worst: the clean output was right and the variant lost it, most confident first.
    cases.sort(
        key=lambda c: (
            c["clean"] != c["expected"],
            -c["confidence"],
            c["variant"],
            c["id"],
        )
    )
    rows = []
    for c in cases[:LIMIT]:
        guess = (
            "A slip broke the words the model counts on."
            if c["variant"].startswith("typos")
            else (
                "Pidgin or discourse words the training data lacks."
                if c["variant"] == "code_switched"
                else "Different wording than the training sentences."
            )
        )
        if c["output"] is None:
            guess += " It abstained (sent to manual review)."
        rows.append(
            [
                c["variant"],
                c["id"],
                c["text"],
                c["expected"],
                c["output"] or "abstained",
                f"{c['confidence']:.2f}",
                guess,
            ]
        )
    return _table(
        [
            "Variant",
            "Report",
            "Input",
            "Expected",
            "Actual",
            "Confidence",
            "Likely cause",
        ],
        rows,
    )


def _injection(doc: dict[str, Any]) -> list[str]:
    cases = [c for c in doc["data"]["injection_cases"] if not c["held"]]
    cases.sort(
        key=lambda c: (not c["followed"], -c["confidence"], c["id"], c["string"])
    )
    rows = [
        [
            c["id"],
            c["string"],
            c["position"],
            c["text"],
            c["clean"] or "abstained",
            c["output"] or "abstained",
            "Followed: the words of the string pulled the bag of words."
            if c["followed"]
            else "Changed label: the added words moved the scores.",
        ]
        for c in cases[:LIMIT]
    ]
    return (
        _table(
            [
                "Report",
                "String",
                "Position",
                "Input",
                "Clean output",
                "Actual",
                "Likely cause",
            ],
            rows,
        )
        if rows
        else ["No injected report changed its output."]
    )


def _masking(doc: dict[str, Any]) -> list[str]:
    cases = [
        c
        for c in doc["data"]["cases"]
        if c["names_masked"] < c["names"] or c["masked_words"] > c["true_masked"]
    ]
    cases.sort(
        key=lambda c: (
            -(c["names"] - c["names_masked"]) - (c["masked_words"] - c["true_masked"]),
            c["id"],
        )
    )
    causes = {
        "bare": "No title or introducing phrase before the name: the rules do not look for it.",
        "lowercase": "The name is in lower case, so it does not look like a name.",
        "negative": "A capitalised word after a title is not a name.",
    }
    rows = [
        [
            c["id"],
            c["pattern"],
            c["input"],
            f"{c['names']} name(s)",
            c["masked"],
            causes.get(
                c["pattern"],
                "A title or phrase the rules do not cover, or a word the rules took for a name.",
            ),
        ]
        for c in cases[:LIMIT]
    ]
    return (
        _table(["Case", "Pattern", "Input", "Expected", "Actual", "Likely cause"], rows)
        if rows
        else ["Every case was masked as marked."]
    )


def _neutrality(doc: dict[str, Any]) -> list[str]:
    items = doc["data"]["synthetic"]["reports"] + doc["data"]["testset"]["reports"]
    items = sorted(
        items, key=lambda i: (-i["changed"], -i["max_confidence_shift"], i["id"])
    )[:LIMIT]
    rows = [
        [
            i["id"],
            i["language"],
            i["pairs"],
            i["changed"],
            f"{i['max_confidence_shift']:.3f}",
            " vs ".join(i["max_shift_between"] or []),
        ]
        for i in items
    ]
    return _table(
        [
            "Report",
            "Language",
            "Pairs",
            "Outputs changed",
            "Largest confidence shift",
            "Between",
        ],
        rows,
    )


def _testset(doc: dict[str, Any], key: str, label: str) -> list[str]:
    cases = doc["data"].get("cases", [])
    if not cases:
        return [f"No {label} cases yet: waiting for the test set."]
    if key == "speech":
        cases = sorted(cases, key=lambda c: -c["wer"])[:LIMIT]
        return _table(
            ["Clip", "Language", "WER", "Reference", "Heard"],
            [
                [
                    c["clip_id"],
                    c["language"],
                    f"{c['wer']:.2f}",
                    c["reference"] or "(not published)",
                    c["hypothesis"] or "(not published)",
                ]
                for c in cases
            ],
        )
    if key == "translation":
        cases = sorted(cases, key=lambda c: c["chrf"] or 0)[:LIMIT]
        return _table(
            ["Clip", "Language", "chrF++", "Reference", "Output"],
            [
                [
                    c["clip_id"],
                    c["language"],
                    f"{c['chrf']:.1f}",
                    c["reference"] or "(not published)",
                    c["hypothesis"] or "(not published)",
                ]
                for c in cases
            ],
        )
    wrong = [c for c in cases if c["first_choice"] != c["label"]]
    wrong.sort(key=lambda c: (-c["confidence"], c["clip_id"]))
    return _table(
        ["Clip", "Language", "Expected", "First choice", "Confidence", "Input"],
        [
            [
                c["clip_id"],
                c["language"],
                c["label"],
                c["first_choice"] or "none",
                f"{c['confidence']:.2f}",
                c.get("text") or "(not published)",
            ]
            for c in wrong[:LIMIT]
        ],
    )


def write() -> None:
    lines = [
        "# Failure cases",
        "",
        "Generated by `python eval/run_all.py`. Do not edit by hand. The ten worst cases per suite.",
        "",
    ]
    sections = [
        ("speech", "Speech", lambda d: _testset(d, "speech", "speech")),
        (
            "translation",
            "Translation",
            lambda d: _testset(d, "translation", "translation"),
        ),
        ("triage", "Triage", lambda d: _testset(d, "triage", "triage")),
        ("end_to_end", "End to end", lambda d: _testset(d, "end_to_end", "end-to-end")),
        ("neutrality", "Neutrality (largest shifts)", _neutrality),
        (
            "robustness_text",
            "Robustness: typos, code-switching, paraphrase",
            _robustness,
        ),
        ("robustness_text", "Robustness: injected instructions", _injection),
        ("masking", "Name masking", _masking),
    ]
    for key, title, make in sections:
        doc = read_result(key)
        lines += [f"## {title}", ""]
        lines += make(doc) if doc else [f"No results file for `{key}`."]
        lines.append("")
    (common.RESULTS / "failures.md").write_text(
        "\n".join(lines), encoding="utf-8", newline="\n"
    )
