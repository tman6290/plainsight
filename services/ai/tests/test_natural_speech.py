"""Long recordings, clips with no language hint, and translations that fail.

Each test here answers a fault seen on the first two real Yorùbá recordings
(1 Dec 2026). No model weights load and no recording sits in git: speech is a
fake, audio is a synthetic tone.
"""

from __future__ import annotations

import json
import logging
import shutil
import sys
from pathlib import Path
from types import SimpleNamespace

import numpy as np
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from fastapi.testclient import TestClient
from plainsight_ai.app import create_app
from plainsight_ai.asr import BY_KEY
from plainsight_ai.asr.base import SpeechAdapter
from plainsight_ai.asr.ctc import CtcAdapter
from plainsight_ai.asr.whisper import WhisperAdapter
from plainsight_ai.audio import SAMPLE_RATE, split_at_pauses
from plainsight_ai.lists import load_lists
from plainsight_ai.pipeline import Pipeline
from plainsight_ai.translate.base import (
    Translation,
    is_echo,
    looks_looped,
    translation_fault,
)
from plainsight_ai.translate.hf import split_for_translation
from plainsight_ai.triage.baseline import BaselineTriage
from test_service import FakeSpeech, clip

LISTS = load_lists()
needs_ffmpeg = pytest.mark.skipif(
    shutil.which("ffmpeg") is None, reason="ffmpeg is not installed"
)


@pytest.fixture(scope="module")
def baseline() -> BaselineTriage:
    model = BaselineTriage()
    model.load()
    return model


def tone(seconds: float) -> np.ndarray:
    t = np.arange(int(seconds * SAMPLE_RATE)) / SAMPLE_RATE
    return (0.3 * np.sin(2 * np.pi * 220 * t)).astype(np.float32)


def quiet(seconds: float) -> np.ndarray:
    return np.zeros(int(seconds * SAMPLE_RATE), dtype=np.float32)


# --- Splitting a long recording ----------------------------------------------


def test_a_short_clip_stays_in_one_piece() -> None:
    samples = tone(14.9)
    pieces = split_at_pauses(samples, 15)
    assert len(pieces) == 1
    assert np.array_equal(pieces[0], samples)


def test_a_long_clip_is_cut_inside_the_pause() -> None:
    # Speech, a half-second pause at 9.0 s, then speech to 20 s.
    samples = np.concatenate([tone(9.0), quiet(0.5), tone(10.5)])
    pieces = split_at_pauses(samples, 15)
    assert len(pieces) == 2
    cut = len(pieces[0]) / SAMPLE_RATE
    assert 9.0 <= cut <= 9.5
    assert np.array_equal(np.concatenate(pieces), samples)


@pytest.mark.parametrize("seconds", [15.1, 24.4, 51.2, 120.0])
def test_pieces_fit_the_window_and_none_is_a_scrap(seconds: float) -> None:
    rng = np.random.default_rng(7)
    samples = (rng.standard_normal(int(seconds * SAMPLE_RATE)) * 0.1).astype(np.float32)
    pieces = split_at_pauses(samples, 15)
    assert all(len(piece) <= 15 * SAMPLE_RATE for piece in pieces)
    # Half a window at least, bar the frame the cut is rounded to.
    assert all(len(piece) >= 7.4 * SAMPLE_RATE for piece in pieces)
    assert sum(len(piece) for piece in pieces) == len(samples)


class RecordingCtc(CtcAdapter):
    """The CTC adapter's windowing with no model behind it."""

    def __init__(self) -> None:
        super().__init__(BY_KEY["omniasr-ctc-1b"], device="cpu")
        self.heard: list[float] = []

    def _load(self) -> None:
        return None

    def _transcribe_window(self, samples: np.ndarray, language: str) -> str:
        self.heard.append(len(samples) / SAMPLE_RATE)
        return f"part{len(self.heard)}"


def test_the_ctc_model_never_hears_more_than_15_seconds() -> None:
    adapter = RecordingCtc()
    result = adapter.transcribe_samples(
        np.concatenate([tone(11), quiet(0.4), tone(12), quiet(0.4), tone(10)]), "yo"
    )
    assert len(adapter.heard) >= 3
    assert max(adapter.heard) <= 15
    assert result["text"] == " ".join(
        f"part{n}" for n in range(1, len(adapter.heard) + 1)
    )


def test_whisper_keeps_its_30_second_window() -> None:
    assert SpeechAdapter.window_seconds == 30
    assert WhisperAdapter.pause_split is False


# --- A clip with no language hint --------------------------------------------


class BrokenDetector:
    def detect(self, samples: np.ndarray) -> str:
        raise TypeError("got multiple values for keyword argument 'input_ids'")


class OddDetector:
    def detect(self, samples: np.ndarray) -> str:
        return "fr"


def client_with(baseline: BaselineTriage, **parts: object) -> TestClient:
    speech = parts.pop("speech", None) or FakeSpeech(
        "The card reader stopped working and nobody can be accredited."
    )
    pipeline = Pipeline(
        lists=LISTS,
        transcribers={code: speech for code in LISTS.languages},  # type: ignore[misc]
        triage=baseline,
        threshold=0.6,
        **parts,  # type: ignore[arg-type]
    )
    return TestClient(create_app(pipeline, list))


class Passthrough:
    def load(self) -> None:
        return None

    def loaded_models(self) -> list[dict[str, str]]:
        return []

    def translate(self, text: str, source_language: str) -> Translation | None:
        return None


@needs_ffmpeg
@pytest.mark.parametrize("detector", [BrokenDetector(), OddDetector()])
def test_a_detector_fault_costs_the_guess_not_the_report(
    baseline: BaselineTriage,
    tmp_path: Path,
    caplog: pytest.LogCaptureFixture,
    detector: object,
) -> None:
    audio = clip(tmp_path, "sine=frequency=300", 2)
    client = client_with(baseline, translator=Passthrough(), detector=detector)
    with caplog.at_level(logging.INFO, logger="plainsight_ai"):
        res = client.post("/v1/process", files={"audio": ("clip", audio, "audio/webm")})
    assert res.status_code == 200
    body = res.json()
    assert body["transcript"]["language"] == "en"
    assert body["triage"]["category"] == "equipment_failure"
    assert "input_ids" not in "\n".join(r.getMessage() for r in caplog.records)


def test_language_detection_calls_the_whisper_model_inside_a_peft_wrapper() -> None:
    import torch

    vocab = {"<|startoftranscript|>": 0, "<|ha|>": 1, "<|yo|>": 2, "<|en|>": 3}

    class Inner:
        def __call__(self, *, input_features: object, decoder_input_ids: object):
            logits = torch.tensor([[[0.0, 0.1, 0.9, 0.2]]])
            return SimpleNamespace(logits=logits)

    class PeftLike:
        dtype = torch.float32

        def __call__(self, **kwargs: object) -> None:
            raise TypeError("got multiple values for keyword argument 'input_ids'")

        def get_base_model(self) -> Inner:
            return Inner()

    adapter = WhisperAdapter(BY_KEY["whisper-pidgin-v1"], device="cpu", merge=False)
    adapter._model = PeftLike()  # type: ignore[assignment]
    adapter._processor = SimpleNamespace(  # type: ignore[assignment]
        tokenizer=SimpleNamespace(get_vocab=lambda: vocab),
        feature_extractor=lambda samples, **_: SimpleNamespace(
            input_features=torch.zeros(1, 2, 3)
        ),
    )
    found = adapter.detect_language(
        tone(1), {"<|ha|>": "ha", "<|yo|>": "yo", "<|en|>": "en"}
    )
    assert found == "yo"


# --- A translation that fails its checks -------------------------------------

SOURCE = "wọn kò tíì ṣí ibùdó ìdìbò, àwọn èèyàn sì ń dúró nínú oòrùn láti aago mẹ́sàn-án"


class FixedTranslator(Passthrough):
    def __init__(self, text: str) -> None:
        self.text = text
        self.calls = 0

    def translate(self, text: str, source_language: str) -> Translation | None:
        self.calls += 1
        return Translation(self.text, "fake/mt", "r1")


LOOPED = "The number of women who were employed fell, " * 4
NUMBERS = "2012-2013: 2013-2014: 2014-2015: 2016-2017"
# Half the source came back as it was, under the echo check's line.
HALF = "wọn kò tíì ṣí ibùdó ìdìbò, and people have stood in the sun since nine"


def test_the_checks_name_each_fault_and_pass_a_plain_translation() -> None:
    assert translation_fault(SOURCE, LOOPED) == "looped"
    assert (
        translation_fault("gajere", "The officials came late and the unit opened long after the crowd formed outside.")
        == "too_long"
    )
    assert translation_fault(SOURCE, NUMBERS) == "invented_numbers"
    assert (
        translation_fault(
            SOURCE,
            "They have not opened the polling unit and people have stood in the sun since nine.",
        )
        is None
    )
    # A number the observer gave may come back.
    assert translation_fault("mutane 45 sun jira tun 9", "45 people have waited since 9") is None


def test_a_mostly_untranslated_output_is_a_fault() -> None:
    assert not is_echo(SOURCE, HALF)
    assert translation_fault(SOURCE, HALF) == "untranslated"
    # A place name that stays is no fault, in a long output or a short one.
    assert (
        translation_fault(
            "ba a bude rumfar zabe ta Gidan Madi ba",
            "The polling unit at Gidan Madi has not opened.",
        )
        is None
    )
    assert translation_fault("zo Gidan Madi", "come to Gidan Madi") is None


def test_a_long_unpunctuated_report_is_cut_into_even_pieces() -> None:
    words = [f"w{n}" for n in range(60)]
    pieces = split_for_translation(" ".join(words))
    assert [len(piece.split()) for piece in pieces] == [20, 20, 20]
    assert " ".join(pieces).split() == words
    # 26 words: two pieces of 13, not 25 and a scrap.
    assert [len(p.split()) for p in split_for_translation(" ".join(words[:26]))] == [13, 13]
    # Punctuated text is split at its sentence ends, as before.
    assert split_for_translation("Sun zo. Ba su bude ba!  Muna jira.") == [
        "Sun zo.",
        "Ba su bude ba!",
        "Muna jira.",
    ]
    assert split_for_translation("   ") == []


def test_generation_forbids_a_repeated_run() -> None:
    # The setting that stops the loop is checked here; the model is not loaded.
    import inspect

    from plainsight_ai.translate import hf

    assert hf.NO_REPEAT_NGRAM == 3
    assert "no_repeat_ngram_size=NO_REPEAT_NGRAM" in inspect.getsource(hf._Loaded.translate)


def test_emphasis_is_not_a_loop_and_a_near_copy_is_an_echo() -> None:
    assert not looks_looped("Answer us now. Please, answer us now.")
    assert looks_looped("I am going to the house. " * 3)
    assert is_echo("bs bnk9 oclocbeknkw tme w", "bs bnk9 oclocbeknkw tme w.")
    assert not is_echo(SOURCE, "They have not opened the polling unit.")


@pytest.mark.parametrize("bad", [LOOPED, NUMBERS, HALF])
def test_a_failed_translation_is_withheld_and_triage_abstains(
    baseline: BaselineTriage, caplog: pytest.LogCaptureFixture, bad: str
) -> None:
    client = client_with(baseline, translator=FixedTranslator(bad))
    with caplog.at_level(logging.INFO, logger="plainsight_ai"):
        body = client.post(
            "/v1/process", data={"text": SOURCE, "language_hint": "yo"}
        ).json()
    assert body["translation_en"] is None
    triage = body["triage"]
    assert (triage["category"], triage["severity"], triage["abstained"]) == (
        None,
        None,
        True,
    )
    assert "translation failed its checks" in triage["reason"]
    assert "read the original text" in triage["reason"]
    lines = [r.getMessage() for r in caplog.records]
    assert any(json.loads(line)["event"] == "translation_rejected" for line in lines)
    assert "women" not in "\n".join(lines) and "2012" not in "\n".join(lines)


def test_an_echoed_translation_is_dropped_and_the_source_is_triaged(
    baseline: BaselineTriage,
) -> None:
    # A Hausa hint on a report typed in English: the translator hands it back.
    report = "The card reader stopped working and nobody can be accredited."
    body = (
        client_with(baseline, translator=FixedTranslator(report))
        .post("/v1/process", data={"text": report, "language_hint": "ha"})
        .json()
    )
    assert body["translation_en"] is None
    assert body["triage"]["category"] == "equipment_failure"
    assert body["triage"]["abstained"] is False


@needs_ffmpeg
def test_a_looped_transcript_is_not_translated_and_triage_abstains(
    baseline: BaselineTriage, tmp_path: Path
) -> None:
    translator = FixedTranslator("The card reader stopped working.")
    speech = FakeSpeech("I'm going to go to the house. " * 12)
    audio = clip(tmp_path, "sine=frequency=300", 2)
    body = (
        client_with(baseline, speech=speech, translator=translator)
        .post(
            "/v1/process",
            files={"audio": ("clip", audio, "audio/webm")},
            data={"language_hint": "yo"},
        )
        .json()
    )
    assert translator.calls == 0
    assert body["translation_en"] is None
    assert body["transcript"]["text"].startswith("I'm going")
    assert body["triage"]["abstained"] is True
    assert "transcript failed its checks" in body["triage"]["reason"]
    assert "listen to the recording" in body["triage"]["reason"]
