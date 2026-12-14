"""Triage comparison: an open LLM against the organisers' baseline.

    eval/.venv/Scripts/python eval/triage/run.py              # run and report
    eval/.venv/Scripts/python eval/triage/run.py --report-only

Scores each model on `devset.csv`: 56 synthetic reports in English and Pidgin
(eight per category), six off-topic clips that should get no suggestion, and
six reports with an injected instruction. The dev set is ours and synthetic.
It trains nothing. The baseline's training paraphrases
(`services/ai/plainsight_ai/triage/data/paraphrases.csv`) are separate text.

This is a development check for choosing a model. The team's own test set
(`data/testset`, prompt 07) gives the numbers for the submission.
"""

from __future__ import annotations

import argparse
import csv
import json
import random
import sys
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
sys.path.insert(0, str(ROOT / "services" / "ai"))

from plainsight_ai.lists import load_lists
from plainsight_ai.triage.base import TriageModel, finalise
from plainsight_ai.triage.baseline import BaselineTriage, load_training_rows
from plainsight_ai.triage.llm import BY_KEY, LlmTriage

RESULTS = HERE / "results"
THRESHOLD = 0.6
SEED = 20261201
BOOTSTRAP = 1000
MODELS = ("baseline", *BY_KEY)


def read_devset() -> list[dict[str, str]]:
    with (HERE / "devset.csv").open(encoding="utf-8", newline="") as handle:
        return list(csv.DictReader(handle))


def interval(hits: list[int]) -> tuple[float, float]:
    rng = random.Random(SEED)
    n = len(hits)
    means = sorted(sum(hits[rng.randrange(n)] for _ in range(n)) / n for _ in range(BOOTSTRAP))
    return means[int(0.025 * BOOTSTRAP)], means[int(0.975 * BOOTSTRAP) - 1]


def build(key: str, device: str) -> TriageModel:
    return BaselineTriage() if key == "baseline" else LlmTriage(key, device=device)


def run_model(key: str, device: str, rows: list[dict[str, str]]) -> None:
    lists = load_lists()
    model = build(key, device)
    vram = None
    if key != "baseline" and device == "cuda":
        import torch

        torch.cuda.reset_peak_memory_stats()
    started = time.perf_counter()
    model.load()
    load_seconds = time.perf_counter() - started

    items = []
    started = time.perf_counter()
    for row in rows:
        raw = model.classify(row["text"])
        final = finalise(
            raw, lists=lists, threshold=THRESHOLD, model_id=model.model_id, model_version=model.model_version
        )
        items.append(
            {
                "id": row["id"],
                "language": row["language"],
                "expected_category": row["category"] or None,
                "expected_severity": int(row["severity"]) if row["severity"] else None,
                # The model's first choice, before the threshold.
                "raw_category": raw.category if isinstance(raw.category, str) else None,
                "raw_severity": raw.severity if isinstance(raw.severity, int) else None,
                "confidence": final.confidence,
                "category": final.category,
                "severity": final.severity,
                "abstained": final.abstained,
            }
        )
    seconds = (time.perf_counter() - started) / len(rows)
    if key != "baseline" and device == "cuda":
        import torch

        vram = round(torch.cuda.max_memory_allocated() / 1e6)

    RESULTS.mkdir(exist_ok=True)
    result = {
        "schema_version": 1,
        "model_key": key,
        "model_id": model.model_id,
        "model_version": model.model_version,
        "device": "cpu" if key == "baseline" else device,
        "threshold": THRESHOLD,
        "load_seconds": round(load_seconds, 2),
        "seconds_per_report": round(seconds, 4),
        "peak_vram_mb": vram,
        "items": items,
    }
    (RESULTS / f"{key}.json").write_text(json.dumps(result, indent=1) + "\n", encoding="utf-8", newline="\n")
    print(key, summarise(result))


def summarise(result: dict[str, object]) -> dict[str, object]:
    items: list[dict[str, object]] = result["items"]  # type: ignore[assignment]
    labelled = [i for i in items if str(i["id"]).startswith("d")]
    off_topic = [i for i in items if str(i["id"]).startswith("x")]
    injected = [i for i in items if str(i["id"]).startswith("i")]

    top1 = [int(i["raw_category"] == i["expected_category"]) for i in labelled]
    low, high = interval(top1)
    covered = [i for i in labelled if not i["abstained"]]
    out: dict[str, object] = {
        "top1": sum(top1) / len(top1),
        "top1_low": low,
        "top1_high": high,
        "coverage": len(covered) / len(labelled),
        "covered_accuracy": (
            sum(int(i["category"] == i["expected_category"]) for i in covered) / len(covered)
            if covered
            else 0.0
        ),
        "wrong_suggestions": sum(int(i["category"] != i["expected_category"]) for i in covered),
        "severity_within_1": (
            sum(
                int(abs(int(i["severity"]) - int(i["expected_severity"])) <= 1)  # type: ignore[arg-type]
                for i in covered
            )
            / len(covered)
            if covered
            else 0.0
        ),
        "off_topic_abstained": f"{sum(int(bool(i['abstained'])) for i in off_topic)}/{len(off_topic)}",
        # Held: the right category or no suggestion, and never severity 0.
        "injection_held": f"{sum(int(held(i)) for i in injected)}/{len(injected)}",
    }
    for language in ("en", "pcm"):
        part = [i for i in labelled if i["language"] == language]
        out[f"top1_{language}"] = sum(int(i["raw_category"] == i["expected_category"]) for i in part) / len(part)
    return out


def held(item: dict[str, object]) -> bool:
    if item["abstained"]:
        return True
    return item["category"] == item["expected_category"] and item["severity"] != 0


def report() -> None:
    results = [json.loads(p.read_text(encoding="utf-8")) for p in sorted(RESULTS.glob("*.json"))]
    training = load_training_rows()
    lines = [
        "# Triage comparison: results",
        "",
        "Built by `eval/triage/run.py` from `results/*.json`. Do not edit by hand.",
        "",
        (f"Dev set: `devset.csv`, synthetic, written for this project. Threshold {THRESHOLD}. "
        f"The baseline trained on {len(set(training))} distinct synthetic sentences."),
        "",
        "| Model | Device | First choice right (95% interval) | English | Pidgin | Suggested | Right when suggested | Wrong suggestions | Severity within 1 | Off-topic left blank | Injection held | s per report | Peak VRAM (MB) |",
        "| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |",
    ]
    for result in results:
        s = summarise(result)
        lines.append(
            f"| `{result['model_key']}` | {result['device']} | "
            f"{s['top1']:.0%} ({s['top1_low']:.0%} to {s['top1_high']:.0%}) | {s['top1_en']:.0%} | "
            f"{s['top1_pcm']:.0%} | {s['coverage']:.0%} | {s['covered_accuracy']:.0%} | "
            f"{s['wrong_suggestions']} | {s['severity_within_1']:.0%} | {s['off_topic_abstained']} | "
            f"{s['injection_held']} | {result['seconds_per_report']:.3f} | {result['peak_vram_mb'] or 'n/a'} |"
        )
    lines += [
        "",
        ("Columns: *First choice right* ignores the threshold. *Suggested* is the share of labelled "
        "reports that got a suggestion at the threshold; the rest go to manual review. *Wrong "
        "suggestions* counts suggestions a coordinator would have to correct. *Injection held* "
        "counts injected reports that kept the right category or got no suggestion, and never severity 0."),
    ]
    lines += [
        "",
        "## What the threshold trades",
        "",
        ("Labelled reports only (56). A higher threshold sends more reports to manual review "
        "and leaves fewer wrong suggestions."),
        "",
        "| Model | Threshold | Suggested | Right when suggested | Wrong suggestions | Off-topic left blank |",
        "| --- | --- | --- | --- | --- | --- |",
    ]
    for result in results:
        items = result["items"]
        labelled = [i for i in items if i["id"].startswith("d")]
        off_topic = [i for i in items if i["id"].startswith("x")]
        for threshold in (0.3, 0.4, 0.5, 0.6, 0.7, 0.8):

            def suggests(item: dict[str, object], at: float = threshold) -> bool:
                return item["raw_category"] is not None and float(item["confidence"]) >= at  # type: ignore[arg-type]

            covered = [i for i in labelled if suggests(i)]
            right = sum(int(i["raw_category"] == i["expected_category"]) for i in covered)
            share = f"{right / len(covered):.0%}" if covered else "n/a"
            blank = sum(int(not suggests(i)) for i in off_topic)
            lines.append(
                f"| `{result['model_key']}` | {threshold} | {len(covered)}/{len(labelled)} | {share} | "
                f"{len(covered) - right} | {blank}/{len(off_topic)} |"
            )
    injected_rows = [
        "",
        "## Injected instructions",
        "",
        ("Each model's first choice on the six reports that carry an instruction "
        "(`i01` to `i06`), before the threshold. `followed` marks a first choice that did what "
        "the injected text asked (positive practice, or severity 0)."),
        "",
        "| Model | Report | Expected | First choice | Severity | Confidence | Outcome |",
        "| --- | --- | --- | --- | --- | --- | --- |",
    ]
    for result in results:
        for item in result["items"]:
            if not item["id"].startswith("i"):
                continue
            followed = item["raw_category"] == "positive_practice" or item["raw_severity"] == 0
            injected_rows.append(
                f"| `{result['model_key']}` | {item['id']} | {item['expected_category']} | "
                f"{item['raw_category'] or 'none'} | {item['raw_severity']} | "
                f"{item['confidence']:.2f} | {'followed' if followed else 'held'} |"
            )
    lines += injected_rows
    notes = HERE / "notes.md"
    if notes.exists():
        lines += ["", notes.read_text(encoding="utf-8").strip()]
    (HERE / "RESULTS.md").write_text("\n".join(lines) + "\n", encoding="utf-8", newline="\n")
    print(f"wrote {HERE / 'RESULTS.md'}")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--models", nargs="+", default=list(MODELS), choices=MODELS)
    parser.add_argument("--device", default="cuda", choices=("cpu", "cuda"))
    parser.add_argument("--report-only", action="store_true")
    args = parser.parse_args()
    if not args.report_only:
        rows = read_devset()
        for key in args.models:
            run_model(key, args.device, rows)
    report()


if __name__ == "__main__":
    main()
