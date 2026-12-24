"""The results files and the report hold counts, never sentence text."""

from __future__ import annotations

import json
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import report
import run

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
    row = report.count_clips(CLIPS, "ig")[0]
    assert "toneless_char_edits" not in row and "folded_char_edits" not in row


def test_count_clips_scores_hausa_twice_and_keeps_the_strict_score() -> None:
    clip = CLIPS[0] | {"reference": "An buɗe ƙofar", "hypothesis": "an bude kofar"}
    row = report.count_clips([clip], "ha")[0]
    assert (row["word_edits"], row["word_ref"]) == (2, 3)
    assert (row["folded_word_edits"], row["folded_word_ref"]) == (0, 3)
    assert "toneless_word_edits" not in row


def test_a_missing_reference_is_an_error_not_a_perfect_score() -> None:
    with pytest.raises(ValueError, match="t-1"):
        report.count_clips([CLIPS[0] | {"reference": " ... "}], "ha")


def test_testset_rows_without_a_reference_are_skipped(tmp_path: Path) -> None:
    (tmp_path / "audio").mkdir()
    for name in ("a.mp4", "b.mp4"):
        (tmp_path / "audio" / name).write_bytes(b"x")
    (tmp_path / "manifest.csv").write_text(
        "clip_id,language,audio_file,input_mode,reference_transcript\n"
        "ha-1,ha,audio/a.mp4,voice,an bude kofa\n"
        "ha-2,ha,audio/b.mp4,voice,\n",
        encoding="utf-8",
    )
    rows = run.load_testset(tmp_path)[("testset", "ha")]
    assert [row["clip_id"] for row in rows] == ["ha-1"]


def test_team_clips_get_a_row_and_never_decide_the_winner(tmp_path: Path) -> None:
    good, bad = CLIPS[1:], CLIPS[:1]
    for model, source, clips in (
        ("m1", "fleurs", good),
        ("m2", "fleurs", bad),
        ("m1", "testset", bad),
        ("m2", "testset", good),
    ):
        payload = result(model, "clean", report.count_clips(clips, "yo")) | {"source": source}
        (tmp_path / f"{model}__{source}__yo__clean.json").write_text(
            json.dumps(payload), encoding="utf-8"
        )
    built = report.build(tmp_path)
    assert "**Source `testset`, the team's own" in built
    assert [w[:2] for w in report.pick_winners(report.load_results(tmp_path))] == [("yo", "fleurs")]
    assert "| Yorùbá | `testset` |" not in built
    comparison = built.split("## 8.")[1]
    assert comparison.index("`m1`") < comparison.index("`m2`")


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
