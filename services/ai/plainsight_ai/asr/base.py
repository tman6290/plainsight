"""The single interface each speech model sits behind."""

from __future__ import annotations

import os
import time
from abc import ABC, abstractmethod
from dataclasses import dataclass
from pathlib import Path
from typing import TypedDict

import numpy as np

from ..audio import SAMPLE_RATE, decode_to_pcm16k, split_at_pauses

# transformers 5.24.1 reads safetensors weights on a thread pool. On Python 3.15
# for Windows that crashes with an access violation (seen 30 Nov 2026 with
# whisper-large-v3-turbo). The switch makes it load on one thread. It must be
# set before transformers loads a model.
os.environ.setdefault("HF_DEACTIVATE_ASYNC_LOAD", "1")

LANGUAGES = ("ha", "yo", "ig", "pcm", "en")

# Longest stretch of audio handed to a model in one pass. Whisper's window is
# 30 s. Longer recordings are cut into windows and the texts joined.
WINDOW_SECONDS = 30


class Transcription(TypedDict):
    text: str
    model_id: str
    model_version: str
    seconds: float


@dataclass(frozen=True)
class ModelSpec:
    """A model pinned to one revision.

    `key` is the short name used in file names and tables. `revision` is a full
    commit hash on the model hub (S6.5). `languages` lists the languages the
    model card claims; the bake-off runs a model on those only.
    """

    key: str
    family: str  # "whisper", "whisper-lora" or "ctc"
    repo_id: str
    revision: str
    languages: tuple[str, ...]
    licence: str
    # Whisper language token per language code, such as {"ha": "ha"}. A missing
    # entry means the model detects the language itself.
    language_tokens: tuple[tuple[str, str], ...] = ()
    # For a LoRA adapter: the base model it sits on.
    base_repo_id: str | None = None
    base_revision: str | None = None
    note: str = ""
    # "clear" once eval/bakeoff/CANDIDATES.md records a commercial-use licence
    # for the weights and the training data. Anything else names the open point.
    licence_status: str = "clear"

    @property
    def model_version(self) -> str:
        if self.base_revision:
            return f"{self.revision}+base.{self.base_revision}"
        return self.revision


class SpeechAdapter(ABC):
    """Load once, then transcribe many clips."""

    # Longest stretch handed to the model in one pass.
    window_seconds: float = WINDOW_SECONDS
    # True: cut windows at pauses (`audio.split_at_pauses`), not at fixed marks.
    pause_split: bool = False

    def __init__(self, spec: ModelSpec, *, device: str = "cuda", half: bool = True) -> None:
        self.spec = spec
        self.device = device
        self.half = half and device == "cuda"
        self.load_seconds = 0.0

    def load(self) -> None:
        started = time.perf_counter()
        self._load()
        self.load_seconds = time.perf_counter() - started

    @abstractmethod
    def _load(self) -> None: ...

    @abstractmethod
    def _transcribe_window(self, samples: np.ndarray, language: str) -> str: ...

    def unload(self) -> None:
        """Free the model. Adapters override this."""

    def transcribe_samples(self, samples: np.ndarray, language: str) -> Transcription:
        """Transcribe decoded 16 kHz mono samples. `seconds` is model time only."""
        started = time.perf_counter()
        if self.pause_split:
            windows = split_at_pauses(samples, self.window_seconds)
        else:
            window = int(self.window_seconds * SAMPLE_RATE)
            windows = [
                samples[start : start + window]
                for start in range(0, max(len(samples), 1), window)
            ]
        parts = [self._transcribe_window(piece, language).strip() for piece in windows]
        seconds = time.perf_counter() - started
        return Transcription(
            text=" ".join(p for p in parts if p),
            model_id=self.spec.repo_id,
            model_version=self.spec.model_version,
            seconds=seconds,
        )

    def transcribe(self, path: str | Path, language: str) -> Transcription:
        """Decode the file with ffmpeg, then transcribe it."""
        return self.transcribe_samples(decode_to_pcm16k(path), language)
