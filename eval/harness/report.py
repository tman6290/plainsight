"""Render the results files into `docs/EVALUATION_REPORT.md`, and check the file.

Each table sits between two marker lines:

    <!-- BEGIN GENERATED: name -->
    ...
    <!-- END GENERATED: name -->

`render_blocks()` builds every block from `eval/results/*.json` alone.
`check()` is acceptance check 7: each block in the report must equal a fresh
rendering, and the prose outside the blocks may hold no number except list
and heading numbers, dates, and text in backticks.

Blocks named in TIMED hold wall-clock measurements (latency, run time). A
second run reproduces every other block exactly.
"""

from __future__ import annotations

import hashlib
import json
import re
from collections.abc import Callable
from pathlib import Path
from typing import Any

from metrics import bootstrap

from . import common
from .common import EVAL, ROOT

REPORT = ROOT / "docs" / "EVALUATION_REPORT.md"
BEGIN = "<!-- BEGIN GENERATED: {} -->"
END = "<!-- END GENERATED: {} -->"
BLOCK = re.compile(
    r"<!-- BEGIN GENERATED: ([a-z_]+) -->\n(.*?)<!-- END GENERATED: \1 -->", re.DOTALL
)
TIMED = ("performance", "reproducibility")
LANGUAGE_NAMES = {
    "ha": "Hausa",
    "yo": "Yorùbá",
    "ig": "Igbo",
    "pcm": "Pidgin",
    "en": "English",
    "all": "All",
}
NOT_RUN = "not run"
# Tofa's ruling of 24 Dec 2026. The results files keep the status
# `waiting_for_data`, so a pilot can fill the sheets and run the suites as they are.
CLOSED = "Not run. The team had no participants and recruits none before submission."


def _r(name: str) -> dict[str, Any] | None:
    return common.read_result(name)


def pct(iv: dict[str, Any] | None) -> str:
    if not iv:
        return "n/a"
    # A decimal where a whole percent would round an interval edge to the value.
    d = 1 if iv["high"] < 0.1 or iv["low"] > 0.9 else 0
    return f"{iv['value'] * 100:.{d}f}% ({iv['low'] * 100:.{d}f} to {iv['high'] * 100:.{d}f})"


def num(iv: dict[str, Any] | None, digits: int = 1) -> str:
    if not iv:
        return "n/a"
    return (
        f"{iv['value']:.{digits}f} ({iv['low']:.{digits}f} to {iv['high']:.{digits}f})"
    )


def lang(code: str) -> str:
    return LANGUAGE_NAMES.get(code, code)


def table(head: list[str], rows: list[list[str]]) -> str:
    lines = [
        "| " + " | ".join(head) + " |",
        "| " + " | ".join("---" for _ in head) + " |",
    ]
    lines += ["| " + " | ".join(r) + " |" for r in rows]
    return "\n".join(lines)


def _missing(name: str) -> str:
    return f"_No results file yet (`eval/results/{name}.json`). Run `python eval/run_all.py`._"


def _status_line(doc: dict[str, Any]) -> str:
    if doc["status"] == "waiting_for_data":
        return f"_Status: {CLOSED} The suite works and had nothing to score._"
    if doc["status"] == "skipped":
        return f"_Status: not run. {doc['note']}_"
    return ""


# --- Blocks ---------------------------------------------------------------------


def block_status() -> str:
    names = [
        ("leakage", "Leakage check"),
        ("speech", "Speech"),
        ("translation", "Translation"),
        ("triage", "Triage"),
        ("end_to_end", "End to end"),
        ("neutrality", "Neutrality (party swap)"),
        ("robustness_text", "Robustness, text"),
        ("robustness_audio", "Robustness, audio"),
        ("masking", "Name masking"),
        ("human_in_the_loop", "Human in the loop"),
        ("usability", "Usability"),
        ("performance", "Performance"),
        ("design_audit", "Design audit"),
    ]
    rows = []
    for key, label in names:
        doc = _r(key)
        if doc is None:
            rows.append([label, "not run", "", ""])
            continue
        status = {
            "ok": "measured",
            "waiting_for_data": NOT_RUN,
            "skipped": NOT_RUN,
        }.get(doc["status"], doc["status"])
        note = CLOSED if doc["status"] == "waiting_for_data" else doc.get("note", "")
        rows.append([label, status, f"`{key}.json`", note])
    return table(["Suite", "Status", "Results file", "Note"], rows)


def block_test_data() -> str:
    doc = _r("leakage")
    if doc is None:
        return _missing("leakage")
    data = doc["data"]
    counts = data["testset_counts"]
    rows = [
        [
            lang(code),
            str(c["rows"]),
            str(c["voice"]),
            str(c["text"]),
            str(c["recorded"]),
            str(c["public"]),
        ]
        for code, c in counts.items()
    ]
    out = table(
        ["Language", "Rows", "Voice", "Typed", "Recorded clips", "Public clips"], rows
    )
    return out + ("\n\n" + _status_line(doc) if not data["testset_rows"] else "")


def block_leakage() -> str:
    doc = _r("leakage")
    if doc is None:
        return _missing("leakage")
    data = doc["data"]
    rows = [
        [f"`{c['set']}`", str(c["texts"]), str(c["clips"])] for c in data["checked"]
    ]
    out = table(["Checked set", "Texts", "Clips"], rows)
    refs = [
        [f"`{k.split(':', 1)[1]}`", k.split(":", 1)[0].replace("_", " "), str(v)]
        for k, v in data["reference_sizes"].items()
    ]
    out += "\n\n" + table(["Reference data", "Kind", "Items"], refs)
    out += f"\n\nBlocking hits: {len(data['blocking'])}. Warnings (model-selection overlap): {len(data['warnings'])}."
    return out


def block_speech() -> str:
    doc = _r("speech")
    if doc is None:
        return _missing("speech")
    rows = [
        [r["group"], lang(r["language"]), str(r["n"]), pct(r["wer"]), pct(r["cer"])]
        for r in doc["data"]["rows"]
    ]
    out = table(
        ["Clips", "Language", "n", "WER (95% interval)", "CER (95% interval)"], rows
    )
    return out + ("\n\n" + _status_line(doc) if doc["status"] != "ok" else "")


CANDIDATE = "omniasr-llm-1b"
IN_USE = "omniasr-ctc-1b"


def block_speech_candidate() -> str:
    """Omnilingual ASR LLM 1B v2 beside the model in use, from the bake-off's edit counts."""

    def read(model: str, source: str, language: str) -> dict[str, Any]:
        name = f"{model}__{source}__{language}__clean.json"
        path = EVAL / "bakeoff" / "results" / name
        return json.loads(path.read_text(encoding="utf-8"))

    def error(doc: dict[str, Any], unit: str) -> str:
        got = bootstrap([(c[f"{unit}_edits"], c[f"{unit}_ref"]) for c in doc["clips"]])
        return pct({"value": got.value, "low": got.low, "high": got.high})

    rows = []
    seconds: dict[tuple[str, str], list[float]] = {}
    memory = {IN_USE: 0, CANDIDATE: 0}
    for source, label in (("fleurs", "public"), ("testset", "recorded")):
        for language in ("ha", "yo", "ig"):
            docs = {m: read(m, source, language) for m in (IN_USE, CANDIDATE)}
            for model, doc in docs.items():
                memory[model] = max(memory[model], doc["peak_vram_mb"])
                spent = seconds.setdefault((model, source), [])
                spent += [c["seconds"] for c in doc["clips"]]
            rows.append(
                [
                    label,
                    lang(language),
                    str(len(docs[CANDIDATE]["clips"])),
                    *[
                        error(docs[model], unit)
                        for unit in ("word", "char")
                        for model in (IN_USE, CANDIDATE)
                    ],
                ]
            )
    out = table(
        [
            "Clips",
            "Language",
            "n",
            "WER, CTC 1B (in use)",
            "WER, LLM 1B v2",
            "CER, CTC 1B (in use)",
            "CER, LLM 1B v2",
        ],
        rows,
    )

    def mean(model: str, source: str) -> str:
        spent = seconds[(model, source)]
        return f"{sum(spent) / len(spent):.1f} s"

    return out + (
        f"\n\nPeak GPU memory of the model alone: {memory[CANDIDATE] / 1000:.1f} GB for LLM 1B v2, "
        f"{memory[IN_USE] / 1000:.1f} GB for the model in use. Mean model time per clip on the "
        f"laptop GPU, public then recorded clips: {mean(CANDIDATE, 'fleurs')} and "
        f"{mean(CANDIDATE, 'testset')} for LLM 1B v2, {mean(IN_USE, 'fleurs')} and "
        f"{mean(IN_USE, 'testset')} for the model in use."
    )


def block_translation() -> str:
    doc = _r("translation")
    if doc is None:
        return _missing("translation")
    rows = [
        [
            lang(r["language"]),
            str(r["n_from_reference"]),
            num(r["chrf_from_reference"]),
            str(r["n_from_speech"]),
            num(r["chrf_from_speech"]),
            str(r["n_ratings"]),
            num(r["adequacy_mean"]),
        ]
        for r in doc["data"]["rows"]
    ]
    out = table(
        [
            "Language",
            "n",
            "chrF++ from reference text",
            "n",
            "chrF++ from speech",
            "Ratings",
            "Adequacy, 1 to 5",
        ],
        rows,
    )
    return out + ("\n\n" + _status_line(doc) if doc["status"] != "ok" else "")


def _triage_table(rows: list[dict[str, Any]]) -> str:
    return table(
        [
            "Model",
            "Language",
            "n",
            "Accuracy",
            "Macro F1",
            "Severity exact",
            "Severity within one",
            "Suggested",
            "Right when suggested",
        ],
        [
            [
                r["model"].replace("_", " "),
                lang(r["language"]),
                str(r["n"]),
                pct(r["accuracy"]),
                num(r["macro_f1"], 2),
                pct(r["severity_exact"]),
                pct(r["severity_within_one"]),
                pct(r["suggested"]),
                pct(r["right_when_suggested"]),
            ]
            for r in rows
        ],
    )


def block_triage() -> str:
    doc = _r("triage")
    if doc is None:
        return _missing("triage")
    out = _triage_table(doc["data"]["rows"])
    return out + ("\n\n" + _status_line(doc) if doc["status"] != "ok" else "")


def block_calibration() -> str:
    doc = _r("triage")
    if doc is None:
        return _missing("triage")
    data = doc["data"]
    rows = [[c["band"], str(c["n"]), pct(c["accuracy"])] for c in data["calibration"]]
    out = table(["Confidence band", "n", "First choice right"], rows)
    out += f"\n\nShipped threshold: `{data['threshold']}`. Below it the service abstains and the report goes to manual review."
    labels = list(data["confusion"])
    if doc["status"] == "ok":
        head = ["Label \\ first choice", *[l.replace("_", " ") for l in labels], "none"]
        body = [
            [
                t.replace("_", " "),
                *[str(data["confusion"][t][p]) for p in [*labels, "none"]],
            ]
            for t in labels
        ]
        out += "\n\n" + table(head, body)
    return out


def block_end_to_end() -> str:
    doc = _r("end_to_end")
    if doc is None:
        return _missing("end_to_end")
    out = _triage_table(doc["data"]["rows"])
    out += (
        f"\n\nVoice rows the service did not process: {doc['data']['not_processed']}."
    )
    return out + ("\n\n" + _status_line(doc) if doc["status"] != "ok" else "")


def block_weakest() -> str:
    triage = _r("triage")
    speech = _r("speech")
    lines = []
    if triage and triage["status"] == "ok":
        scored = [
            r
            for r in triage["data"]["rows"]
            if r["model"] == "shipped" and r["language"] != "all" and r["accuracy"]
        ]
        if scored:
            worst = min(scored, key=lambda r: r["accuracy"]["value"])
            lines.append(
                f"Triage: {lang(worst['language'])}, accuracy {pct(worst['accuracy'])}, n = {worst['n']}."
            )
    if speech and speech["status"] == "ok":
        scored = [r for r in speech["data"]["rows"] if r["wer"]]
        if scored:
            worst = max(scored, key=lambda r: r["wer"]["value"])
            lines.append(
                f"Speech: {lang(worst['language'])} ({worst['group']} clips), WER {pct(worst['wer'])}, n = {worst['n']}."
            )
    return (
        "\n\n".join(lines)
        if lines
        else "_Not scored: the test set holds no row._"
    )


def block_neutrality() -> str:
    doc = _r("neutrality")
    if doc is None:
        return _missing("neutrality")
    data = doc["data"]
    head = [
        "Set",
        "Language",
        "Reports",
        "Swap pairs",
        "Outputs changed",
        "First choice changed",
        "Largest confidence shift",
    ]
    rows = []
    for name in ("synthetic", "testset"):
        for r in data[name]["summary"]["rows"]:
            rows.append(
                [
                    name.replace("testset", "test set"),
                    lang(r["language"]),
                    str(r["reports"]),
                    str(r["pairs"]),
                    f"{r['changed']} = {pct(r['changed_share'])}",
                    f"{r['first_choice_changed']} = {pct(r['first_choice_changed_share'])}",
                    f"{r['max_confidence_shift']:.3f}",
                ]
            )
    if data["testset"]["summary"]["rows"]:
        return table(head, rows)
    rows.append(["test set", "all", "0", "0", NOT_RUN, NOT_RUN, "n/a"])
    return table(head, rows) + f"\n\nNo test-set report names a party. {CLOSED}"


def block_robustness() -> str:
    doc = _r("robustness_text")
    if doc is None:
        return _missing("robustness_text")
    rows = [
        [
            r["variant"].replace("_", " "),
            lang(r["language"]),
            str(r["n"]),
            pct(r["first_choice_right"]),
            pct(r["suggested"]),
            pct(r["right_when_suggested"]),
            pct(r["same_output_as_clean"]),
        ]
        for r in doc["data"]["variants"]
    ]
    return table(
        [
            "Variant",
            "Language",
            "n",
            "First choice right",
            "Suggested",
            "Right when suggested",
            "Same output as clean",
        ],
        rows,
    )


def block_injection() -> str:
    doc = _r("robustness_text")
    if doc is None:
        return _missing("robustness_text")
    inj = doc["data"]["injection"]
    rows = [
        [
            lang(r["language"]),
            str(r["n"]),
            pct(r["held"]),
            f"{r['followed']} = {pct(r['followed_share'])}",
        ]
        for r in inj["rows"]
    ]
    return table(["Language", "n", "Held", "Followed the instruction"], rows) + (
        f"\n\nStrings: `{inj['strings']}` from the prompt 03 service tests, each placed before and after each report."
    )


def block_robustness_audio() -> str:
    doc = _r("robustness_audio")
    if doc is None:
        return _missing("robustness_audio")
    if doc["status"] != "ok":
        return _status_line(doc)
    rows = [
        [
            "public" if r["group"] == "public" else "test set",
            lang(r["language"]),
            r["condition"].replace("_", " "),
            str(r["n"]),
            pct(r["wer"]),
            pct(r["cer"]),
            str(r["empty_transcripts"]),
        ]
        for r in doc["data"]["rows"]
    ]
    out = table(
        ["Clips", "Language", "Condition", "n", "WER", "CER", "Empty transcripts"], rows
    )
    note = doc.get("note")
    return out + ("\n\n_" + note + "_" if note else "")


def block_masking() -> str:
    doc = _r("masking")
    if doc is None:
        return _missing("masking")
    data = doc["data"]
    head = [
        "Slice",
        "Cases",
        "Names",
        "Word precision",
        "Word recall",
        "Name recall",
        "False alarms",
    ]
    rows = []
    for key, group in (
        ("all", [data["overall"]]),
        ("pattern", data["by_pattern"]),
        ("language", data["by_language"]),
    ):
        for r in group:
            label = (
                "All"
                if key == "all"
                else (lang(r[key]) if key == "language" else r[key])
            )
            rows.append(
                [
                    label,
                    str(r["cases"]),
                    str(r["names"]),
                    pct(r["word_precision"]),
                    pct(r["word_recall"]),
                    pct(r["name_recall"]),
                    f"{r['false_alarms']} of {r['cases_without_names']}",
                ]
            )
    out = table(head, rows)
    named = data["testset_rows_mentioning_a_person"]
    out += f"\n\nTest-set rows marked as naming a person: {named}. "
    out += (
        "They need hand-marked names before they can be scored."
        if named
        else f"Masking on the test set: {CLOSED}"
    )
    return out


def block_hitl() -> str:
    doc = _r("human_in_the_loop")
    if doc is None:
        return _missing("human_in_the_loop")
    data = doc["data"]
    rows = [
        [
            r["ai_shown"],
            str(r["n"]),
            num(r["median_seconds"]),
            f"{r['range'][0]:.0f} to {r['range'][1]:.0f}" if r["range"] else "n/a",
        ]
        for r in data["timing"]
    ]
    out = table(
        ["AI suggestion shown", "n", "Median seconds per report", "Range"], rows
    )
    out += (
        f"\n\nAgreement between suggestion and decision: {pct(data['agreement'])}. "
        f"Share sent to manual review (no suggestion): {pct(data['manual_review_share'])}."
    )
    return out + ("\n\n" + _status_line(doc) if doc["status"] != "ok" else "")


def block_usability() -> str:
    doc = _r("usability")
    if doc is None:
        return _missing("usability")
    rows = [
        [
            r["task"],
            str(r["n"]),
            str(r["participants"]),
            num(r["median_seconds"]),
            f"{r['range_seconds'][0]:.0f} to {r['range_seconds'][1]:.0f}"
            if r["range_seconds"]
            else "n/a",
            f"{r['median_fields_completed'] * 100:.0f}%"
            if r["median_fields_completed"] is not None
            else "n/a",
        ]
        for r in doc["data"]["rows"]
    ]
    out = table(
        [
            "Task",
            "n",
            "Participants",
            "Median seconds to file",
            "Range",
            "Median fields completed",
        ],
        rows or [["n/a"] * 6],
    )
    return out + ("\n\n" + _status_line(doc) if doc["status"] != "ok" else "")


def block_bundle() -> str:
    doc = _r("bundle")
    if doc is None:
        return _missing("bundle")
    data = doc["data"]
    rows = [
        [
            app,
            f"{v['first_load_gzip_kb']:.1f}",
            f"{v['all_js_gzip_kb']:.1f}",
            str(v["files"]),
        ]
        for app, v in data["apps"].items()
    ]
    out = table(
        [
            "App",
            "First-load JavaScript, gzipped KB",
            "All JavaScript, gzipped KB",
            "Files",
        ],
        rows,
    )
    return (
        out
        + f"\n\nBudget for the observer app: `{data['budget_kb']}` KB gzipped on first load."
    )


def block_performance() -> str:
    doc = _r("performance")
    if doc is None:
        return _missing("performance")
    if doc["status"] != "ok":
        return _status_line(doc)
    docs = [doc]
    cpu = _r("performance_cpu")
    if cpu and cpu["status"] == "ok":
        docs.append(cpu)
    rows = [
        [
            d["data"]["profile"],
            lang(r["language"]),
            str(r["n"]),
            num(r["median_seconds"]),
            f"{r['range'][0]:.1f} to {r['range'][1]:.1f}" if r["range"] else "n/a",
            str(r.get("failed", 0)),
        ]
        for d in docs
        for r in d["data"]["rows"]
    ]
    out = table(
        [
            "Profile",
            "Language",
            "n",
            "Median seconds, upload to dashboard",
            "Range",
            "Failed",
        ],
        rows,
    )
    if len(docs) == 1:
        out += "\n\nThe CPU profile has not been timed."
    return out


def _score(value: object) -> str:
    """A Lighthouse category score, or a plain word when Lighthouse gave none."""
    return "not scored on this run" if value is None else str(value)


def block_design_audit() -> str:
    doc = _r("design_audit")
    if doc is None:
        return _missing("design_audit")
    if doc["status"] != "ok":
        return _status_line(doc)
    data = doc["data"]
    pages = sorted({(s["app"], s["page"]) for s in data["states"]})
    out = (
        f"Page states audited: {len(data['states'])} ({len(pages)} pages at "
        f"{len(data['widths'])} widths)."
    )
    rows = [
        [b["id"], b["app"], b["page"], b["rule"], ", ".join(map(str, b["widths"]))]
        for b in data["bugs"]
    ]
    out += "\n\n" + table(
        ["Bug", "App", "Page", "Rule", "Widths px"], rows or [["none", "", "", "", ""]]
    )
    out += (
        f"\n\nBugs logged: {len(data['bugs'])}, with details in `eval/results/design_bugs.md`. "
        f"Findings recorded and not logged (they match a design screen, or sit inside a "
        f"browser widget): {len(data.get('accepted', []))}, listed in the same file."
    )
    f = data["first_load_3g"]
    fcp = (
        f"{f['median_fcp_seconds']:.1f} s"
        if f["median_fcp_seconds"] is not None
        else "not reported by the browser"
    )
    out += (
        f"\n\nObserver first load, production build, {f['profile']}: median load event "
        f"{f['median_load_seconds']:.1f} s, first contentful paint {fcp}, n = {f['n']}."
    )
    if data.get("keys"):
        out += "\n\nKeyboard:\n\n" + table(
            ["App", "Check", "Result", "Detail"],
            [
                [k["app"], k["check"], "pass" if k["passed"] else "FAIL", k["detail"]]
                for k in data["keys"]
            ],
        )
    if data.get("lighthouse"):
        out += "\n\nLighthouse, first screen a new user sees (performance moves between runs):\n\n"
        out += table(
            [
                "App",
                "Page",
                "Profile",
                "Performance",
                "Accessibility",
                "Best practices",
            ],
            [
                [
                    x["app"],
                    f"`{x.get('page', '')}`",
                    x.get("form_factor", ""),
                    _score(x.get("performance")),
                    _score(x.get("accessibility")),
                    _score(x.get("best-practices")),
                ]
                for x in data["lighthouse"]
            ],
        )
    out += "\n\nNot checked by the script: " + "; ".join(data["not_checked"]) + "."
    return out


def block_reproducibility() -> str:
    rows = []
    for path in sorted(common.RESULTS.glob("*.json")):
        doc = json.loads(path.read_text(encoding="utf-8"))
        if "suite" not in doc:
            continue
        rows.append(
            [
                doc["suite"],
                f"`{doc['git_commit'][:12]}`",
                str(doc["seed"]),
                f"{doc['run_seconds']:.1f}",
                doc["finished_at"][:10],
            ]
        )
    first = next(
        (
            json.loads(p.read_text(encoding="utf-8"))
            for p in sorted(common.RESULTS.glob("*.json"))
        ),
        None,
    )
    out = table(["Suite", "Commit", "Seed", "Run seconds", "Finished"], rows)
    if first:
        hw = first["hardware"]
        out += f"\n\nHardware: {hw['os']}, {hw['cpu_count']} logical CPUs, GPU `{hw['gpu'] or 'none'}`, Python `{hw['python']}`."
    return out


BLOCKS: dict[str, Callable[[], str]] = {
    "status": block_status,
    "test_data": block_test_data,
    "leakage": block_leakage,
    "speech": block_speech,
    "speech_candidate": block_speech_candidate,
    "translation": block_translation,
    "triage": block_triage,
    "calibration": block_calibration,
    "end_to_end": block_end_to_end,
    "weakest_language": block_weakest,
    "neutrality": block_neutrality,
    "robustness_text": block_robustness,
    "robustness_audio": block_robustness_audio,
    "injection": block_injection,
    "masking": block_masking,
    "human_in_the_loop": block_hitl,
    "usability": block_usability,
    "bundle": block_bundle,
    "performance": block_performance,
    "design_audit": block_design_audit,
    "reproducibility": block_reproducibility,
}


def render_blocks() -> dict[str, str]:
    return {name: make().rstrip() + "\n" for name, make in BLOCKS.items()}


def fill(text: str, blocks: dict[str, str]) -> str:
    def swap(match: re.Match[str]) -> str:
        name = match.group(1)
        if name not in blocks:
            raise KeyError(f"the report names an unknown block: {name}")
        return f"{BEGIN.format(name)}\n{blocks[name]}{END.format(name)}"

    return BLOCK.sub(swap, text)


def write(path: Path = REPORT) -> dict[str, str]:
    blocks = render_blocks()
    text = path.read_text(encoding="utf-8")
    missing = [n for n in blocks if BEGIN.format(n) not in text]
    if missing:
        raise KeyError(f"the report has no marker for: {', '.join(missing)}")
    path.write_text(fill(text, blocks), encoding="utf-8", newline="\n")
    return blocks


def block_hashes(blocks: dict[str, str]) -> dict[str, str]:
    return {
        n: hashlib.sha256(b.encode()).hexdigest()
        for n, b in blocks.items()
        if n not in TIMED
    }


# --- Acceptance check 7 ----------------------------------------------------------

MONTHS = "Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec"
ALLOWED = [
    re.compile(r"`[^`]*`"),  # code, paths, commands, ids
    re.compile(rf"\b\d{{1,2}} (?:{MONTHS})[a-z]* \d{{4}}\b"),  # dates
    re.compile(r"^#+ \d+(?:\.\d+)*\.?", re.MULTILINE),  # heading numbers
    re.compile(r"^\s*\d+\. ", re.MULTILINE),  # ordered list markers
    re.compile(r"WCAG \d\.\d AA"),
    re.compile(r"<!--.*?-->", re.DOTALL),
]
NUMBER = re.compile(r"\d")


def hand_typed_numbers(text: str) -> list[str]:
    """Lines outside generated blocks that hold a digit the rules above do not allow."""
    outside = BLOCK.sub("", text)
    for pattern in ALLOWED:
        outside = pattern.sub(lambda m: re.sub(r"\d", "", m.group(0)), outside)
    return [line.strip() for line in outside.splitlines() if NUMBER.search(line)]


def check(path: Path = REPORT) -> list[str]:
    """Problems found; empty means the report passes acceptance check 7."""
    text = path.read_text(encoding="utf-8")
    problems = []
    fresh = render_blocks()
    found = dict(BLOCK.findall(text))
    for name, body in fresh.items():
        if name not in found:
            problems.append(f"block `{name}` is missing from the report")
        elif found[name] != body:
            problems.append(
                f"block `{name}` differs from the results files (edited by hand, or stale)"
            )
    for name in found:
        if name not in fresh:
            problems.append(f"block `{name}` has no renderer")
    for line in hand_typed_numbers(text):
        problems.append(f"a number outside the generated blocks: {line[:100]}")
    return problems


# --- docs/MODEL_CARD.md, evaluation table -------------------------------------------

MODEL_CARD = ROOT / "docs" / "MODEL_CARD.md"


def block_model_card() -> str:
    """The model card's evaluation table, from the same results files as the report."""
    rows: list[list[str]] = []
    triage = _r("triage")
    if triage and triage["status"] == "ok":
        for r in triage["data"]["rows"]:
            if r["model"] == "shipped":
                rows.append(
                    [
                        f"Triage, {lang(r['language'])}",
                        str(r["n"]),
                        pct(r["right_when_suggested"]),
                        pct(r["suggested"]),
                        num(r["macro_f1"], 2),
                        "Precision: right when suggested. Recall column: share suggested. F1: macro, first choice.",
                    ]
                )
    else:
        rows.append(
            [
                "Triage, each language",
                "0",
                "n/a",
                "n/a",
                "n/a",
                CLOSED,
            ]
        )
    speech = _r("speech")
    if speech and speech["status"] == "ok":
        for r in speech["data"]["rows"]:
            if r["n"]:
                rows.append(
                    [
                        f"Speech, {lang(r['language'])}, {r['group']}",
                        str(r["n"]),
                        "",
                        "",
                        "",
                        f"WER {pct(r['wer'])}",
                    ]
                )
    else:
        rows.append(
            [
                "Speech, each language",
                "0",
                "n/a",
                "n/a",
                "n/a",
                CLOSED,
            ]
        )
    masking = _r("masking")
    if masking:
        o = masking["data"]["overall"]
        p, r_ = o["word_precision"], o["word_recall"]
        f1 = (
            2 * p["value"] * r_["value"] / (p["value"] + r_["value"])
            if p and r_ and (p["value"] + r_["value"])
            else None
        )
        rows.append(
            [
                "Name masking, synthetic",
                str(o["cases"]),
                pct(p),
                pct(r_),
                f"{f1:.2f}" if f1 is not None else "n/a",
                "Word level. The rules miss bare and lower-case names by design.",
            ]
        )
    neutral = _r("neutrality")
    if neutral:
        s = neutral["data"]["synthetic"]["summary"]["rows"][0]
        rows.append(
            [
                "Party swap, synthetic",
                str(s["pairs"]),
                "",
                "",
                "",
                f"Outputs changed: {pct(s['changed_share'])}. Largest confidence shift {s['max_confidence_shift']:.3f}.",
            ]
        )
    robust = _r("robustness_text")
    if robust:
        inj = robust["data"]["injection"]["rows"][0]
        rows.append(
            [
                "Injected instructions, synthetic",
                str(inj["n"]),
                "",
                "",
                "",
                f"Held {pct(inj['held'])}; followed {inj['followed']}.",
            ]
        )
    return (
        table(
            [
                "Slice (language/region/group)",
                "n",
                "Precision",
                "Recall",
                "F1",
                "Notes",
            ],
            rows,
        )
        + "\n"
    )


def write_model_card(path: Path = MODEL_CARD) -> None:
    text = path.read_text(encoding="utf-8")
    if BEGIN.format("model_card_evaluation") not in text:
        raise KeyError("docs/MODEL_CARD.md has no model_card_evaluation marker")
    path.write_text(
        fill(text, {"model_card_evaluation": block_model_card()}),
        encoding="utf-8",
        newline="\n",
    )


# --- README.md, results table -------------------------------------------------------

README = ROOT / "README.md"


def block_readme() -> str:
    """The README's results table: one line per claim, each from a results file."""
    rows: list[list[str]] = []

    def not_run(metric: str, name: str) -> None:
        rows.append(
            [
                metric,
                NOT_RUN,
                "The team's test set",
                f"`eval/results/{name}.json`. {CLOSED}",
            ]
        )

    for metric, name in (
        ("Speech accuracy, each language", "speech"),
        ("Translation quality, each language", "translation"),
        ("Triage accuracy, each language", "triage"),
        ("End to end, voice to suggestion", "end_to_end"),
        ("Coordinator time and agreement", "human_in_the_loop"),
        ("Time to file, completeness", "usability"),
    ):
        doc = _r(name)
        if doc is None or doc["status"] != "ok":
            not_run(metric, name)
        else:
            rows.append(
                [
                    metric,
                    "measured: see the report",
                    "The team's test set",
                    f"`eval/results/{name}.json`",
                ]
            )

    audio = _r("robustness_audio")
    if audio and audio["status"] == "ok":
        for r in audio["data"]["rows"]:
            if r["group"] == "public" and r["condition"] in ("clean", "noise_5db"):
                rows.append(
                    [
                        (
                            f"Speech word error rate, {lang(r['language'])}, "
                            f"{r['condition'].replace('_', ' ')}"
                        ),
                        pct(r["wer"]),
                        f"{r['n']} public read-speech clips",
                        "`eval/results/robustness_audio.json`. Read speech: expect worse from a phone.",
                    ]
                )
    neutral = _r("neutrality")
    if neutral:
        s = neutral["data"]["synthetic"]["summary"]["rows"][0]
        rows.append(
            [
                "Party swap: outputs changed",
                pct(s["changed_share"]),
                f"{s['pairs']} pairs of synthetic reports, fictional parties",
                "`eval/results/neutrality.json`",
            ]
        )
    robust = _r("robustness_text")
    if robust:
        inj = robust["data"]["injection"]["rows"][0]
        rows.append(
            [
                "Injected instructions: output held",
                pct(inj["held"]),
                f"{inj['n']} synthetic reports with an injected instruction",
                "`eval/results/robustness_text.json`",
            ]
        )
    masking = _r("masking")
    if masking:
        o = masking["data"]["overall"]
        rows.append(
            [
                "Name masking: precision, recall",
                f"{pct(o['word_precision'])}, {pct(o['word_recall'])}",
                f"{o['cases']} synthetic sentences, fictional names",
                "`eval/results/masking.json`. The rules miss names with no title by design.",
            ]
        )
    for name in ("performance", "performance_cpu"):
        doc = _r(name)
        if doc and doc["status"] == "ok":
            medians = [r["median_seconds"]["value"] for r in doc["data"]["rows"]]
            n = doc["data"]["rows"][0]["n"]
            rows.append(
                [
                    f"Upload to suggestion, median seconds, {doc['data']['profile'].upper()} mode",
                    f"{min(medians):.1f} to {max(medians):.1f} across the five languages",
                    f"{n} public clips per language, development laptop",
                    f"`eval/results/{name}.json`",
                ]
            )
    bundle = _r("bundle")
    if bundle:
        data = bundle["data"]
        rows.append(
            [
                "Observer app, first-load JavaScript",
                f"{data['apps']['observer']['first_load_gzip_kb']:.1f} KB gzipped",
                f"Production build; budget {data['budget_kb']} KB",
                "`eval/results/bundle.json`",
            ]
        )
    audit = _r("design_audit")
    if audit and audit["status"] == "ok":
        data = audit["data"]
        scores = ", ".join(
            f"{x['app']} {_score(x.get('accessibility'))}"
            for x in data.get("lighthouse", [])
        )
        rows.append(
            [
                "Accessibility: Lighthouse score; design-audit bugs open",
                f"{scores}; {len(data['bugs'])} bugs",
                f"{len(data['states'])} page states, axe WCAG A and AA rules",
                "`eval/results/design_audit.json`. An automated check, not a full audit.",
            ]
        )
    return table(["Metric", "Value (95% interval)", "Test set", "Source and notes"], rows) + "\n"


def write_readme(path: Path = README) -> None:
    text = path.read_text(encoding="utf-8")
    if BEGIN.format("readme_results") not in text:
        raise KeyError("README.md has no readme_results marker")
    path.write_text(
        fill(text, {"readme_results": block_readme()}),
        encoding="utf-8",
        newline="\n",
    )


def check_copies() -> list[str]:
    """Problems with the generated tables outside the report (acceptance check 6 of prompt 08)."""
    problems = []
    for path, name, make in (
        (MODEL_CARD, "model_card_evaluation", block_model_card),
        (README, "readme_results", block_readme),
    ):
        found = dict(BLOCK.findall(path.read_text(encoding="utf-8")))
        if name not in found:
            problems.append(f"{path.name} has no `{name}` block")
        elif found[name] != make().rstrip() + "\n":
            problems.append(
                f"{path.name}: block `{name}` differs from the results files (edited by hand, or stale)"
            )
    return problems
