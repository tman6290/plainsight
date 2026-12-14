"""Build the pipeline from the environment and say which models each mode loads.

Two modes:

- `gpu`: the bake-off winners, in half precision on one 8 GB card.
- `cpu`: smaller models for a machine with no GPU (a judge's laptop). Slower
  and less accurate; the pipeline still runs end to end.

Environment (all optional):

    PLAINSIGHT_AI_MODE         gpu | cpu | auto (default auto: gpu when CUDA is there)
    PLAINSIGHT_AI_SPEECH       on | off (default on). Off serves typed reports only.
    PLAINSIGHT_AI_TRANSLATE    on | off (default on)
    PLAINSIGHT_AI_TRIAGE       baseline | qwen2.5-0.5b | qwen2.5-1.5b (default per mode)
    TRIAGE_CONFIDENCE_THRESHOLD  0 to 1 (default 0.6)
"""

from __future__ import annotations

import os
from dataclasses import dataclass

import numpy as np

from .lists import load_lists
from .pipeline import Pipeline, Transcriber
from .translate.base import NoTranslator, Translator
from .triage.base import TriageModel

# Speech model key per language (services/ai/plainsight_ai/asr/registry.py).
SPEECH = {
    "gpu": {
        "ha": "omniasr-ctc-1b",
        "yo": "omniasr-ctc-1b",
        "ig": "omniasr-ctc-1b",
        "pcm": "whisper-pidgin-v1",
        "en": "whisper-large-v3-turbo",
    },
    # One CTC model and one Whisper model, both small enough for a laptop CPU.
    "cpu": {
        "ha": "omniasr-ctc-300m",
        "yo": "omniasr-ctc-300m",
        "ig": "omniasr-ctc-300m",
        "pcm": "whisper-large-v3-turbo",
        "en": "whisper-large-v3-turbo",
    },
}

# Translation model key per language (translate/hf.py). Pidgin and English have
# no entry: they pass through and the triage stage reads them as they stand.
TRANSLATION = {
    # MADLAD-400 3B, 4-bit: about 3.2 GB of VRAM beside 3.7 GB of speech models.
    "gpu": {"ha": "madlad400-3b", "yo": "madlad400-3b", "ig": "madlad400-3b"},
    # Small enough for a CPU. Far weaker (eval/translation/RESULTS.md).
    "cpu": {"ha": "m2m100-418m", "yo": "m2m100-418m", "ig": "m2m100-418m"},
}
TRANSLATION_QUANT = {"gpu": "4bit", "cpu": "none"}

TRIAGE = {"gpu": "baseline", "cpu": "baseline"}

# With no hint, Whisper picks among the languages it has a token for.
DETECT_CANDIDATES = {"<|ha|>": "ha", "<|yo|>": "yo", "<|en|>": "en"}


@dataclass(frozen=True)
class Settings:
    mode: str
    speech: bool
    translate: bool
    triage: str
    threshold: float

    @property
    def device(self) -> str:
        return "cuda" if self.mode == "gpu" else "cpu"


def read_settings() -> Settings:
    mode = os.environ.get("PLAINSIGHT_AI_MODE", "auto").lower()
    if mode not in ("gpu", "cpu", "auto"):
        raise ValueError("PLAINSIGHT_AI_MODE must be gpu, cpu or auto")
    if mode == "auto":
        import torch

        mode = "gpu" if torch.cuda.is_available() else "cpu"
    threshold = float(os.environ.get("TRIAGE_CONFIDENCE_THRESHOLD", "0.6"))
    if not 0.0 <= threshold <= 1.0:
        raise ValueError("TRIAGE_CONFIDENCE_THRESHOLD must sit between 0 and 1")
    return Settings(
        mode=mode,
        speech=os.environ.get("PLAINSIGHT_AI_SPEECH", "on").lower() != "off",
        translate=os.environ.get("PLAINSIGHT_AI_TRANSLATE", "on").lower() != "off",
        triage=os.environ.get("PLAINSIGHT_AI_TRIAGE", TRIAGE[mode]).lower(),
        threshold=threshold,
    )


class _NoSpeech:
    """Stands in when speech is off. A voice report gets an empty transcript."""

    def transcribe_samples(self, samples: np.ndarray, language: str) -> dict[str, object]:
        return {"text": "", "model_id": "none", "model_version": "none", "seconds": 0.0}


class _WhisperDetector:
    def __init__(self, adapter: object) -> None:
        self._adapter = adapter

    def detect(self, samples: np.ndarray) -> str:
        return str(self._adapter.detect_language(samples, DETECT_CANDIDATES))  # type: ignore[attr-defined]


@dataclass
class Built:
    pipeline: Pipeline
    settings: Settings
    models: list[dict[str, str]]


def build(settings: Settings | None = None) -> Built:
    """Load every model once. Takes a while on a cold start; the health route answers after it."""
    settings = settings or read_settings()
    lists = load_lists()
    models: list[dict[str, str]] = []

    transcribers: dict[str, Transcriber] = {}
    detector = None
    if settings.speech:
        from .asr import BY_KEY as SPEECH_SPECS
        from .asr import create_adapter

        wanted = list(dict.fromkeys(SPEECH[settings.mode].values()))
        loaded: dict[str, object] = {}
        # A LoRA adapter and its base model, both wanted: load the base once,
        # keep the adapter unmerged, and switch it off for the base's calls.
        for key in wanted:
            spec = SPEECH_SPECS[key]
            base_key = next(
                (
                    other
                    for other in wanted
                    if spec.family == "whisper-lora"
                    and SPEECH_SPECS[other].repo_id == spec.base_repo_id
                    and SPEECH_SPECS[other].revision == spec.base_revision
                ),
                None,
            )
            if base_key is not None:
                from .asr.whisper import WhisperAdapter, WhisperBaseView

                host = WhisperAdapter(spec, device=settings.device, merge=False)
                host.load()
                view = WhisperBaseView(host, SPEECH_SPECS[base_key])
                view.load()
                loaded[key], loaded[base_key] = host, view
                for item in (host, view):
                    models.append(
                        {"stage": "speech", "model_id": item.spec.repo_id, "model_version": item.spec.model_version}
                    )
        for language, key in SPEECH[settings.mode].items():
            if key not in loaded:
                adapter = create_adapter(key, device=settings.device)
                adapter.load()
                loaded[key] = adapter
                models.append(
                    {"stage": "speech", "model_id": adapter.spec.repo_id, "model_version": adapter.spec.model_version}
                )
            transcribers[language] = loaded[key]  # type: ignore[assignment]
        whisper = loaded.get("whisper-large-v3-turbo")
        if whisper is not None:
            detector = _WhisperDetector(whisper)
    else:
        transcribers = {language: _NoSpeech() for language in lists.languages}

    translator: Translator = NoTranslator()
    if settings.translate:
        from .translate.hf import HfTranslator

        translator = HfTranslator(
            TRANSLATION[settings.mode],
            device=settings.device,
            half=settings.device == "cuda",
            quant=TRANSLATION_QUANT[settings.mode],
        )
        translator.load()
        models += [{"stage": "translation", **item} for item in translator.loaded_models()]

    triage: TriageModel
    if settings.triage == "baseline":
        from .triage.baseline import BaselineTriage

        triage = BaselineTriage()
    else:
        from .triage.llm import LlmTriage

        triage = LlmTriage(settings.triage, device=settings.device)
    triage.load()
    models.append({"stage": "triage", "model_id": triage.model_id, "model_version": triage.model_version})

    if settings.device == "cuda":
        # Loading leaves freed blocks in PyTorch's cache (over 1 GB after the
        # quantised translator). Hand them back, or the card runs full and
        # Windows pages GPU memory to RAM, which slows each report.
        import gc

        import torch

        gc.collect()
        torch.cuda.empty_cache()

    pipeline = Pipeline(
        lists=lists,
        transcribers=transcribers,
        translator=translator,
        triage=triage,
        threshold=settings.threshold,
        detector=detector,
    )
    return Built(pipeline, settings, models)
