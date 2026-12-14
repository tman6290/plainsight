"""The shipped pipeline for typed English and Pidgin reports, in process.

English and Pidgin pass through untranslated in both service modes
(`services/ai/plainsight_ai/service.py`, TRANSLATION), and triage is the
TF-IDF baseline in both modes. So for these two languages this object runs
the same code, the same model and the same threshold as `POST /v1/process`,
with no GPU. Hausa, Yorùbá and Igbo need the translator: those go through the
running service (`processor.py`).
"""

from __future__ import annotations

import os
from dataclasses import dataclass
from functools import cached_property

from plainsight_ai.lists import Lists, load_lists
from plainsight_ai.pipeline import Pipeline
from plainsight_ai.translate.base import NoTranslator
from plainsight_ai.triage.baseline import BaselineTriage

TEXT_LANGUAGES = ("en", "pcm")


def shipped_threshold() -> float:
    """The service default, unless the environment overrides it as the service would."""
    os.environ.setdefault("PLAINSIGHT_AI_MODE", "cpu")
    from plainsight_ai.service import read_settings

    return read_settings().threshold


@dataclass(frozen=True)
class Output:
    category: str | None
    severity: int | None
    confidence: float
    abstained: bool
    # The classifier's top choice before the threshold, and its probability.
    first_choice: str | None

    def label(self) -> tuple[str | None, int | None, bool]:
        return (self.category, self.severity, self.abstained)


class TextPipeline:
    def __init__(self) -> None:
        self.lists: Lists = load_lists()
        self.threshold = shipped_threshold()
        self.triage = BaselineTriage()
        self.triage.load()
        self.pipeline = Pipeline(
            lists=self.lists,
            transcribers={},
            translator=NoTranslator(),
            triage=self.triage,
            threshold=self.threshold,
        )

    @cached_property
    def models(self) -> list[dict[str, str]]:
        return [
            {
                "stage": "triage",
                "model_id": self.triage.model_id,
                "model_version": self.triage.model_version,
                "threshold": str(self.threshold),
            }
        ]

    def run(self, text: str, language: str) -> Output:
        if language not in TEXT_LANGUAGES:
            raise ValueError(f"{language} needs the translator; use the AI service")
        result = self.pipeline.process(
            audio_path=None, text=text, language_hint=language
        )
        triage = result["triage"]
        assert isinstance(triage, dict)
        raw = self.triage.classify(text.strip())
        return Output(
            category=triage["category"],
            severity=triage["severity"],
            confidence=float(triage["confidence"]),
            abstained=bool(triage["abstained"]),
            first_choice=raw.category if isinstance(raw.category, str) else None,
        )
