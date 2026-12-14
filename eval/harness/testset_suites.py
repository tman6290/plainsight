"""The suites that need the team's test set: speech, translation, triage, end to end,
human in the loop and usability.

They read `data/testset/manifest.csv` (format: `data/testset/README.md`) and
the usability sheets under `eval/usability/`. With no data they write a results
file with status `waiting_for_data` and n = 0 for each language, so the report
shows the gap. Nothing here tunes a threshold: the shipped value is read and
reported, never searched.
"""

from __future__ import annotations

import csv
import time
from collections import Counter, defaultdict
from collections.abc import Sequence
from pathlib import Path
from typing import Any

from metrics import clip_counts
from normalise import normalise
from plainsight_ai.triage.baseline import BaselineTriage, strip_places

from . import manifest
from .common import (
    EVAL,
    ROOT,
    Run,
    bootstrap,
    interval_or_none,
    median,
    wilson,
    write_result,
)
from .processor import Processed, Processor
from .textpipe import TEXT_LANGUAGES, TextPipeline

LANGUAGES = manifest.LANGUAGES
PUBLIC_SOURCES = ("fleurs", "common_voice")
CONFIDENCE_BANDS = ((0.0, 0.2), (0.2, 0.4), (0.4, 0.6), (0.6, 0.8), (0.8, 1.0001))
USABILITY = EVAL / "usability"
ADEQUACY = ROOT / "data" / "testset" / "adequacy.csv"


def _status(n: int) -> str:
    return "ok" if n else "waiting_for_data"


# --- Speech --------------------------------------------------------------------


def _rate(items: Sequence[tuple[int, int, int, int]], word: bool) -> float | None:
    edits = sum(i[0] if word else i[2] for i in items)
    length = sum(i[1] if word else i[3] for i in items)
    return None if length == 0 else edits / length


def speech(
    run_: Run,
    rows: list[manifest.Row],
    processed: dict[str, Processed],
    models: list[dict[str, str]],
) -> dict[str, Any]:
    started = time.perf_counter()
    table = []
    cases = []
    for group in ("recorded", "public"):
        for language in LANGUAGES:
            items = []
            for row in rows:
                if row.language != language or row.input_mode != "voice":
                    continue
                if (row.source in PUBLIC_SOURCES) != (group == "public"):
                    continue
                got = processed.get(row.clip_id)
                transcript = (got.pipeline or {}).get("transcript") if got else None
                if transcript is None or not row.reference_transcript:
                    continue
                ref, hyp = (
                    normalise(row.reference_transcript),
                    normalise(str(transcript["text"])),
                )
                c = clip_counts(ref, hyp)
                items.append((c.word_edits, c.word_ref, c.char_edits, c.char_ref))
                cases.append(
                    {
                        "clip_id": row.clip_id,
                        "language": language,
                        "group": group,
                        "wer": c.word_edits / c.word_ref if c.word_ref else 0.0,
                        "reference": row.reference_transcript
                        if row.publishable_text
                        else None,
                        "hypothesis": str(transcript["text"])
                        if row.publishable_text
                        else None,
                    }
                )
            rng = run_.rng(f"speech:{group}:{language}")
            table.append(
                {
                    "group": group,
                    "language": language,
                    "n": len(items),
                    "wer": interval_or_none(
                        bootstrap(items, lambda s: _rate(s, True), rng)
                    ),
                    "cer": interval_or_none(
                        bootstrap(items, lambda s: _rate(s, False), rng)
                    ),
                }
            )
    n = sum(r["n"] for r in table)
    return write_result(
        "speech",
        run_,
        status=_status(n),
        models=models,
        data={"rows": table, "cases": cases},
        seconds=time.perf_counter() - started,
    )


# --- Translation ----------------------------------------------------------------


def _chrf(pairs: Sequence[tuple[str, str]]) -> float | None:
    from sacrebleu.metrics import CHRF

    if not pairs:
        return None
    return (
        CHRF(word_order=2)
        .corpus_score([h for h, _ in pairs], [[r for _, r in pairs]])
        .score
    )


def _adequacy() -> dict[str, list[float]]:
    """clip_id to the native speakers' ratings (1 to 5). Bunmi's sheet: data/testset/adequacy.csv."""
    if not ADEQUACY.exists():
        return {}
    ratings: dict[str, list[float]] = defaultdict(list)
    with ADEQUACY.open(encoding="utf-8", newline="") as handle:
        for row in csv.DictReader(handle):
            if row.get("adequacy_1_5", "").strip():
                ratings[row["clip_id"]].append(float(row["adequacy_1_5"]))
    return ratings


def translation(
    run_: Run,
    rows: list[manifest.Row],
    processed: dict[str, Processed],
    models: list[dict[str, str]],
) -> dict[str, Any]:
    started = time.perf_counter()
    ratings = _adequacy()
    table = []
    cases = []
    for language in ("ha", "yo", "ig"):
        from_reference: list[tuple[str, str]] = []
        from_speech: list[tuple[str, str]] = []
        rated: list[float] = []
        for row in rows:
            if row.language != language or not row.reference_translation_en:
                continue
            got = processed.get(row.clip_id)
            if got and got.translation_from_reference:
                from_reference.append(
                    (got.translation_from_reference, row.reference_translation_en)
                )
                cases.append(
                    {
                        "clip_id": row.clip_id,
                        "language": language,
                        "chrf": _chrf(
                            [
                                (
                                    got.translation_from_reference,
                                    row.reference_translation_en,
                                )
                            ]
                        ),
                        "reference": row.reference_translation_en
                        if row.publishable_text
                        else None,
                        "hypothesis": got.translation_from_reference
                        if row.publishable_text
                        else None,
                    }
                )
            spoken = (got.pipeline or {}).get("translation_en") if got else None
            if spoken and row.input_mode == "voice":
                from_speech.append((str(spoken["text"]), row.reference_translation_en))
            rated.extend(ratings.get(row.clip_id, []))
        table.append(
            {
                "language": language,
                "n_from_reference": len(from_reference),
                "chrf_from_reference": interval_or_none(
                    bootstrap(
                        from_reference,
                        _chrf,
                        run_.rng(f"mt:ref:{language}"),
                        resamples=500,
                    )
                ),
                "n_from_speech": len(from_speech),
                "chrf_from_speech": interval_or_none(
                    bootstrap(
                        from_speech,
                        _chrf,
                        run_.rng(f"mt:asr:{language}"),
                        resamples=500,
                    )
                ),
                "n_ratings": len(rated),
                "adequacy_mean": interval_or_none(
                    bootstrap(
                        rated, lambda s: sum(s) / len(s), run_.rng(f"mt:adq:{language}")
                    )
                ),
            }
        )
    n = sum(r["n_from_reference"] + r["n_from_speech"] for r in table)
    return write_result(
        "translation",
        run_,
        status=_status(n),
        models=models,
        data={
            "metric": "chrF++ (sacrebleu CHRF, word_order=2)",
            "rows": table,
            "cases": cases,
        },
        seconds=time.perf_counter() - started,
        note="Pidgin and English pass through untranslated, so they have no row.",
    )


# --- Triage ---------------------------------------------------------------------


def organisers_baseline() -> BaselineTriage:
    """The organisers' baseline: the same TF-IDF model trained on their starter reports only."""
    starter = ROOT / "data" / "starter" / "incident_reports_synthetic.csv"
    with starter.open(encoding="utf-8", newline="") as handle:
        rows = [
            (strip_places(r["description"]), r["category"])
            for r in csv.DictReader(handle)
        ]
    model = BaselineTriage(rows=rows)
    model.model_id = "organisers/tfidf-logreg-starter-only"
    model.load()
    return model


def _macro_f1(pairs: Sequence[tuple[str, str | None]]) -> float | None:
    labels = sorted({t for t, _ in pairs})
    if not labels:
        return None
    scores = []
    for label in labels:
        tp = sum(1 for t, p in pairs if t == label and p == label)
        fp = sum(1 for t, p in pairs if t != label and p == label)
        fn = sum(1 for t, p in pairs if t == label and p != label)
        denom = 2 * tp + fp + fn
        scores.append(0.0 if denom == 0 else 2 * tp / denom)
    return sum(scores) / len(scores)


def _triage_rows(
    run_: Run, items: list[dict[str, Any]], name: str, threshold: float
) -> list[dict[str, Any]]:
    """items: language, label, severity, first_choice, first_severity, confidence."""
    out = []
    for language in ("all", *LANGUAGES):
        subset = [i for i in items if language == "all" or i["language"] == language]
        n = len(subset)
        right = sum(i["first_choice"] == i["label"] for i in subset)
        suggested = [
            i for i in subset if i["confidence"] >= threshold and i["first_choice"]
        ]
        with_sev = [
            i
            for i in subset
            if i["severity"] is not None and i["first_severity"] is not None
        ]
        out.append(
            {
                "model": name,
                "language": language,
                "n": n,
                "accuracy": interval_or_none(wilson(right, n)),
                "macro_f1": interval_or_none(
                    bootstrap(
                        [(i["label"], i["first_choice"]) for i in subset],
                        _macro_f1,
                        run_.rng(f"f1:{name}:{language}"),
                    )
                ),
                "severity_exact": interval_or_none(
                    wilson(
                        sum(i["severity"] == i["first_severity"] for i in with_sev),
                        len(with_sev),
                    )
                ),
                "severity_within_one": interval_or_none(
                    wilson(
                        sum(
                            abs(i["severity"] - i["first_severity"]) <= 1
                            for i in with_sev
                        ),
                        len(with_sev),
                    )
                ),
                "suggested": interval_or_none(wilson(len(suggested), n)),
                "abstention": interval_or_none(wilson(n - len(suggested), n)),
                "right_when_suggested": interval_or_none(
                    wilson(
                        sum(i["first_choice"] == i["label"] for i in suggested),
                        len(suggested),
                    )
                ),
            }
        )
    return out


def _classify(
    model: BaselineTriage, text: str, typical: dict[str, int]
) -> tuple[str | None, int | None, float]:
    raw = model.classify(text)
    category = raw.category if isinstance(raw.category, str) else None
    return category, typical.get(category or "", None), float(raw.confidence or 0.0)


def triage(
    run_: Run,
    rows: list[manifest.Row],
    pipeline: TextPipeline,
    organisers: BaselineTriage,
) -> dict[str, Any]:
    started = time.perf_counter()
    typical = {c.id: c.typical_severity for c in pipeline.lists.categories}
    ours: list[dict[str, Any]] = []
    theirs: list[dict[str, Any]] = []
    cases = []
    for row in rows:
        text = row.triage_input.strip()
        if not text or not row.category:
            continue
        for model, sink in ((pipeline.triage, ours), (organisers, theirs)):
            category, severity, confidence = _classify(model, text, typical)
            sink.append(
                {
                    "clip_id": row.clip_id,
                    "language": row.language,
                    "label": row.category,
                    "severity": row.severity,
                    "first_choice": category,
                    "first_severity": severity,
                    "confidence": confidence,
                }
            )
        cases.append({**ours[-1], "text": text if row.publishable_text else None})
    threshold = pipeline.threshold
    labels = sorted({c.id for c in pipeline.lists.categories})
    confusion = {t: {p: 0 for p in [*labels, "none"]} for t in labels}
    for i in ours:
        if i["label"] in confusion:
            confusion[i["label"]][i["first_choice"] or "none"] += 1
    calibration = []
    for low, high in CONFIDENCE_BANDS:
        band = [i for i in ours if low <= i["confidence"] < high]
        calibration.append(
            {
                "band": f"{low:.1f} to {min(high, 1.0):.1f}",
                "n": len(band),
                "accuracy": interval_or_none(
                    wilson(
                        sum(i["first_choice"] == i["label"] for i in band), len(band)
                    )
                ),
            }
        )
    data = {
        "input": "Reference transcript (en, pcm) or reference translation (ha, yo, ig): the triage stage with perfect upstream stages.",
        "threshold": threshold,
        "rows": _triage_rows(run_, ours, "shipped", threshold)
        + _triage_rows(run_, theirs, "organisers_baseline", threshold),
        "confusion": confusion,
        "calibration": calibration,
        "cases": cases,
    }
    models = pipeline.models + [
        {
            "stage": "triage",
            "model_id": organisers.model_id,
            "model_version": organisers.model_version,
        }
    ]
    return write_result(
        "triage",
        run_,
        status=_status(len(ours)),
        models=models,
        data=data,
        seconds=time.perf_counter() - started,
    )


# --- End to end -------------------------------------------------------------------


def end_to_end(
    run_: Run,
    rows: list[manifest.Row],
    processed: dict[str, Processed],
    pipeline: TextPipeline,
    models: list[dict[str, str]],
) -> dict[str, Any]:
    """Voice in, category out: the triage stage reads what speech and translation produced."""
    started = time.perf_counter()
    typical = {c.id: c.typical_severity for c in pipeline.lists.categories}
    items = []
    not_processed = 0
    for row in rows:
        if row.input_mode != "voice" or not row.category:
            continue
        got = processed.get(row.clip_id)
        if not got or not got.pipeline:
            not_processed += 1
            continue
        translation = got.pipeline.get("translation_en")
        transcript = got.pipeline.get("transcript") or {}
        english = (
            str(translation["text"]) if translation else str(transcript.get("text", ""))
        )
        category, severity, confidence = (None, None, 0.0)
        if len(english.strip()) >= 8:
            category, severity, confidence = _classify(
                pipeline.triage, english.strip(), typical
            )
        items.append(
            {
                "clip_id": row.clip_id,
                "language": row.language,
                "label": row.category,
                "severity": row.severity,
                "first_choice": category,
                "first_severity": severity,
                "confidence": confidence,
            }
        )
    data = {
        "rows": _triage_rows(run_, items, "shipped_end_to_end", pipeline.threshold),
        "not_processed": not_processed,
        "cases": items,
    }
    return write_result(
        "end_to_end",
        run_,
        status=_status(len(items)),
        models=models,
        data=data,
        seconds=time.perf_counter() - started,
    )


# --- Human in the loop and usability ------------------------------------------------


def _read_sheet(path: Path) -> list[dict[str, str]]:
    if not path.exists():
        return []
    with path.open(encoding="utf-8", newline="") as handle:
        return [
            r for r in csv.DictReader(handle) if any(v.strip() for v in r.values() if v)
        ]


def _share(text: str) -> float | None:
    text = text.strip()
    if not text:
        return None
    if "/" in text:
        done, total = text.split("/", 1)
        return float(done) / float(total) if float(total) else None
    return float(text)


def human_in_the_loop(run_: Run) -> dict[str, Any]:
    """From eval/usability/review_timing.csv: one row per report a coordinator reviewed in a session."""
    started = time.perf_counter()
    sheet = _read_sheet(USABILITY / "review_timing.csv")
    rows = []
    for shown in ("yes", "no"):
        times = [
            float(r["seconds"])
            for r in sheet
            if r["ai_shown"].strip().lower() == shown and r["seconds"].strip()
        ]
        rows.append(
            {
                "ai_shown": shown,
                "n": len(times),
                "median_seconds": interval_or_none(
                    bootstrap(times, median, run_.rng(f"hitl:{shown}"))
                ),
                "range": [min(times), max(times)] if times else None,
            }
        )
    with_ai = [r for r in sheet if r["ai_shown"].strip().lower() == "yes"]
    suggested = [r for r in with_ai if r["ai_category"].strip()]
    agree = sum(
        r["ai_category"].strip() == r["final_category"].strip() for r in suggested
    )
    data = {
        "timing": rows,
        "agreement": interval_or_none(wilson(agree, len(suggested))),
        "manual_review_share": interval_or_none(
            wilson(len(with_ai) - len(suggested), len(with_ai))
        ),
        "decisions": dict(Counter(r["decision"].strip() for r in with_ai)),
    }
    return write_result(
        "human_in_the_loop",
        run_,
        status=_status(len(sheet)),
        models=[],
        data=data,
        seconds=time.perf_counter() - started,
    )


def usability(run_: Run) -> dict[str, Any]:
    """From eval/usability/sessions.csv: participant code, language, task, time-to-file, fields completed."""
    started = time.perf_counter()
    sheet = _read_sheet(USABILITY / "sessions.csv")
    tasks: dict[str, list[dict[str, str]]] = defaultdict(list)
    for r in sheet:
        tasks[r["task"].strip()].append(r)
    rows = []
    for task in sorted(tasks):
        items = tasks[task]
        times = [
            float(r["time_to_file_seconds"])
            for r in items
            if r["time_to_file_seconds"].strip()
        ]
        shares = [
            s for s in (_share(r["fields_completed"]) for r in items) if s is not None
        ]
        rows.append(
            {
                "task": task,
                "n": len(items),
                "participants": len({r["participant_code"] for r in items}),
                "median_seconds": interval_or_none(
                    bootstrap(times, median, run_.rng(f"usab:{task}"))
                ),
                "range_seconds": [min(times), max(times)] if times else None,
                "median_fields_completed": median(shares),
            }
        )
    return write_result(
        "usability",
        run_,
        status=_status(len(sheet)),
        models=[],
        data={"rows": rows},
        seconds=time.perf_counter() - started,
    )


def process_all(rows: list[manifest.Row], processor: Processor) -> dict[str, Processed]:
    return {row.clip_id: processor.process(row) for row in rows}


__all__ = [
    "TEXT_LANGUAGES",
    "end_to_end",
    "human_in_the_loop",
    "organisers_baseline",
    "process_all",
    "speech",
    "translation",
    "triage",
    "usability",
]
