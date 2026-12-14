"""Send test-set rows through the AI service as shipped, and keep its answers.

The service (`npm run dev:ai`, 127.0.0.1:8000) runs the speech, translation
and triage models with the shipped settings. Without it, typed English and
Pidgin rows still run through the in-process copy of the same pipeline
(`textpipe.py`); every other row is counted as not processed, and the suites
say so.
"""

from __future__ import annotations

import os
from dataclasses import dataclass
from typing import Any

import httpx

from .manifest import Row
from .textpipe import TEXT_LANGUAGES, TextPipeline

SERVICE_URL = os.environ.get("PLAINSIGHT_AI_URL", "http://127.0.0.1:8000")


@dataclass
class Processed:
    """The service's answer for one row, or None where it could not run."""

    pipeline: dict[str, Any] | None
    # The translator alone, fed the reference transcript (ha, yo, ig only).
    translation_from_reference: str | None


class Processor:
    def __init__(self, text: TextPipeline, url: str = SERVICE_URL) -> None:
        self.text = text
        self.url = url
        self.models: list[dict[str, str]] = []
        self.service_up = False
        try:
            health = httpx.get(f"{url}/v1/health", timeout=5).json()
            self.service_up = health.get("status") == "ok"
            self.models = list(health.get("models", []))
        except (httpx.HTTPError, ValueError):
            self.service_up = False

    def _post(
        self, *, text: str | None, audio: bytes | None, language: str
    ) -> dict[str, Any]:
        files = (
            {"audio": ("clip", audio, "application/octet-stream")}
            if audio is not None
            else None
        )
        data = {"language_hint": language}
        if text is not None:
            data["text"] = text
        response = httpx.post(
            f"{self.url}/v1/process", data=data, files=files, timeout=600
        )
        response.raise_for_status()
        return dict(response.json())

    def process(self, row: Row) -> Processed:
        pipeline: dict[str, Any] | None = None
        translated: str | None = None
        voice = (
            row.input_mode == "voice"
            and row.audio_path is not None
            and row.audio_path.exists()
        )
        if self.service_up:
            if voice:
                assert row.audio_path is not None
                pipeline = self._post(
                    text=None, audio=row.audio_path.read_bytes(), language=row.language
                )
            elif row.input_mode == "text" and row.reference_transcript:
                pipeline = self._post(
                    text=row.reference_transcript, audio=None, language=row.language
                )
            if row.language not in TEXT_LANGUAGES and row.reference_transcript:
                answer = self._post(
                    text=row.reference_transcript, audio=None, language=row.language
                )
                translation = answer.get("translation_en")
                translated = translation["text"] if translation else None
        elif (
            row.input_mode == "text"
            and row.language in TEXT_LANGUAGES
            and row.reference_transcript
        ):
            out = self.text.run(row.reference_transcript, row.language)
            pipeline = {
                "transcript": None,
                "translation_en": None,
                "triage": {
                    "category": out.category,
                    "severity": out.severity,
                    "confidence": out.confidence,
                    "abstained": out.abstained,
                },
                "local": True,
            }
        return Processed(pipeline, translated)
