"""The results files and the report hold counts, never sentence text."""

from __future__ import annotations

import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import report

CLIPS = [
    {
        "clip_id": "t-1",
        "reference": "Àwọn Òṣìṣẹ́ dé ní aago mẹ́jọ.",
        "hypothesis": "awọn oṣiṣẹ de ni aago mẹjọ",
        "audio_seconds": 10.0,
        "seconds": 0.5,
    },
    {
        "clip_id": "t-2",
        "reference": "Ọkọ̀ náà ti dé",
        "hypothesis": "ọkọ̀ náà ti dé",
        "audio_seconds": 5.0,
        "seconds": 0.25,
    },
]


def result(model: str, variant: str, clips: list[dict]) -> dict:
    return {
        "model_key": model,
        "model_licence": "MIT",
        "licence_status": "clear",
        "weights": [
            {"repo_id": "org/" + model, "revision": "a" * 40, "file": "model.safetensors", "sha256": "f" * 64}
        ],
        "source": "fleurs",
        "language": "yo",
        "variant": variant,
        "decode_language": None,
        "decoding": "greedy, 30 s windows",
        "device": "cuda",
        "gpu": "test",
        "precision": "float16",
        "load_seconds": 1.0,
        "peak_vram_mb": 1000,
        "limit": None,
        "seed": 20261130,
        "versions": {"torch": "x"},
        "clips": clips,
    }


def test_count_clips_drops_text_and_scores_yoruba_twice() -> None:
    counted = report.count_clips(CLIPS, "yo")
    assert all("reference" not in c and "hypothesis" not in c for c in counted)
    first = counted[0]
    assert first["word_ref"] == 6
    assert first["word_edits"] == 5  # five words differ by tone marks alone; "aago" matches
    assert first["toneless_word_edits"] == 0
    assert counted[1]["char_edits"] == 0


def test_other_languages_get_one_score() -> None:
    assert "toneless_char_edits" not in report.count_clips(CLIPS, "ha")[0]


def test_report_is_deterministic_and_quotes_no_sentence(tmp_path: Path) -> None:
    for model, variant in (("m1", "clean"), ("m1", "opus24"), ("m2", "clean")):
        payload = result(model, variant, report.count_clips(CLIPS, "yo"))
        (tmp_path / f"{model}__fleurs__yo__{variant}.json").write_text(
            json.dumps(payload), encoding="utf-8"
        )
    first = report.build(tmp_path)
    assert first == report.build(tmp_path)
    assert "aago" not in first
    assert "| Yorùbá | `fleurs` | `m1` |" in first


def test_smoke_runs_are_not_evidence(tmp_path: Path) -> None:
    payload = result("m1", "clean", report.count_clips(CLIPS, "yo")) | {"limit": 3}
    (tmp_path / "m1__fleurs__yo__clean.json").write_text(json.dumps(payload), encoding="utf-8")
    assert "No results yet." in report.build(tmp_path)
