"""The report pipeline: decode, language, transcribe, translate, triage.

Each stage sits behind an interface, so a model swaps without a change here.
The pipeline returns suggestions only. A coordinator decides.
"""

from __future__ import annotations

import json
import logging
import threading
import time
from dataclasses import dataclass, field
from pathlib import Path
from typing import Protocol

import numpy as np

from .audio import SAMPLE_RATE, decode_to_pcm16k, duration_seconds
from .lists import Lists
from .translate.base import Translator, is_echo, looks_looped, translation_fault
from .triage.base import TriageModel, finalise, no_text, unreliable

log = logging.getLogger("plainsight_ai")

MAX_AUDIO_SECONDS = 120
# A clip whose loudest moments stay under this level is silence. Speech models
# invent words for silence, so the pipeline skips them. 0.0002 is about -74 dBFS:
# a muted microphone, not a quiet speaker. Quiet speech must pass (public test
# clips of real speech run as low as 0.0005 over the whole clip).
SILENCE_RMS = 0.0002
_FRAME = SAMPLE_RATE // 50  # 20 ms
# A transcript shorter than this holds no report.
MIN_REPORT_CHARS = 8


class AudioTooLong(ValueError):
    """The recording runs past MAX_AUDIO_SECONDS."""


class Transcriber(Protocol):
    """A loaded speech model. `asr.SpeechAdapter` fits this."""

    def transcribe_samples(
        self, samples: np.ndarray, language: str
    ) -> dict[str, object]: ...


class LanguageDetector(Protocol):
    def detect(self, samples: np.ndarray) -> str: ...


@dataclass
class Pipeline:
    lists: Lists
    # One speech model per language code.
    transcribers: dict[str, Transcriber]
    translator: Translator
    triage: TriageModel
    threshold: float
    detector: LanguageDetector | None = None
    # With no hint and no detector, a report is read as this language.
    default_language: str = "en"
    # The GPU serves one report at a time.
    _lock: threading.Lock = field(default_factory=threading.Lock, repr=False)

    def process(
        self,
        *,
        audio_path: Path | None,
        text: str | None,
        language_hint: str | None,
    ) -> dict[str, object]:
        with self._lock:
            return self._process(audio_path, text, language_hint)

    def _detect(self, samples: np.ndarray) -> str:
        """The language of a clip sent with no hint.

        A detector fault costs the guess, not the report: the clip is then
        read as the default language.
        """
        if self.detector is None:
            return self.default_language
        try:
            language = self.detector.detect(samples)
        except Exception as error:  # noqa: BLE001
            log.error(
                json.dumps(
                    {"event": "language_detect_error", "type": type(error).__name__}
                )
            )
            return self.default_language
        return language if language in self.transcribers else self.default_language

    def _process(
        self, audio_path: Path | None, text: str | None, language_hint: str | None
    ) -> dict[str, object]:
        timings: dict[str, int] = {}
        transcript: dict[str, object] | None = None

        def timed(name: str, started: float) -> None:
            timings[name] = round((time.perf_counter() - started) * 1000)

        language = language_hint if language_hint in self.lists.languages else None

        if audio_path is not None:
            started = time.perf_counter()
            samples = decode_to_pcm16k(audio_path)
            if duration_seconds(samples) > MAX_AUDIO_SECONDS:
                raise AudioTooLong
            timed("decode", started)

            if language is None:
                started = time.perf_counter()
                language = self._detect(samples)
                timed("language", started)

            started = time.perf_counter()
            transcriber = self.transcribers[language]
            if _is_silence(samples):
                spec = getattr(transcriber, "spec", None)
                transcript = {
                    "text": "",
                    "language": language,
                    "model_id": getattr(spec, "repo_id", "none"),
                    "model_version": getattr(spec, "model_version", "none"),
                }
            else:
                heard = transcriber.transcribe_samples(samples, language)
                transcript = {
                    "text": str(heard["text"]),
                    "language": language,
                    "model_id": str(heard["model_id"]),
                    "model_version": str(heard["model_version"]),
                }
            timed("transcribe", started)
            source = str(transcript["text"])
        else:
            source = (text or "").strip()
            language = language or self.default_language

        # A stage that fails its checks ends the chain: nothing downstream reads
        # text the service does not trust, and the coordinator is told why.
        distrusted: str | None = None
        if transcript is not None and looks_looped(source):
            distrusted = "transcript"

        translation: dict[str, object] | None = None
        english = source
        if source and language != "en" and distrusted is None:
            started = time.perf_counter()
            translated = self.translator.translate(source, language)
            timed("translate", started)
            # An echo is no translation: the source passes through as it
            # stands, the same as a language the translator does not handle.
            if translated is not None and not is_echo(source, translated.text):
                fault = translation_fault(source, translated.text)
                if fault is None:
                    english = translated.text
                    translation = {
                        "text": translated.text,
                        "model_id": translated.model_id,
                        "model_version": translated.model_version,
                    }
                else:
                    distrusted = "translation"
                    # The fault's name only. The text stays out of the log (S6.7).
                    log.warning(
                        json.dumps({"event": "translation_rejected", "fault": fault})
                    )

        started = time.perf_counter()
        if len(english.strip()) < MIN_REPORT_CHARS:
            triage = no_text(self.triage.model_id, self.triage.model_version)
        elif distrusted is not None:
            triage = unreliable(
                self.triage.model_id, self.triage.model_version, distrusted
            )
        else:
            triage = finalise(
                self.triage.classify(english),
                lists=self.lists,
                threshold=self.threshold,
                model_id=self.triage.model_id,
                model_version=self.triage.model_version,
            )
        timed("triage", started)

        return {
            "transcript": transcript,
            "translation_en": translation,
            "triage": triage.as_dict(),
            "timings_ms": timings,
        }


def _is_silence(samples: np.ndarray) -> bool:
    if len(samples) < SAMPLE_RATE // 4:
        return True
    usable = len(samples) - len(samples) % _FRAME
    frames = samples[:usable].astype(np.float64).reshape(-1, _FRAME)
    loud = np.percentile(np.sqrt(np.mean(np.square(frames), axis=1)), 95)
    return float(loud) < SILENCE_RMS
