"""CTC adapter: w2v-BERT 2.0 fine-tunes and other `AutoModelForCTC` checkpoints."""

from __future__ import annotations

import gc

import numpy as np

from ..audio import SAMPLE_RATE
from .base import SpeechAdapter


class CtcAdapter(SpeechAdapter):
    """Greedy CTC decoding with no language model. The language hint is unused.

    omniASR CTC 1B reads a clip of up to about 18 s well and returns unreadable
    or empty text past about 20 s (seen 1 Dec 2026 on natural Yorùbá speech).
    So a recording is cut at pauses into pieces of 15 s or less, and the texts
    are joined. The frame probabilities do not flag the failure: they score
    the unreadable text as high as the good text.
    """

    window_seconds = 15
    pause_split = True

    _model = None
    _processor = None

    def _load(self) -> None:
        import torch
        from transformers import AutoModelForCTC, AutoProcessor

        dtype = torch.float16 if self.half else torch.float32
        self._processor = AutoProcessor.from_pretrained(
            self.spec.repo_id, revision=self.spec.revision, trust_remote_code=False
        )
        self._model = (
            AutoModelForCTC.from_pretrained(
                self.spec.repo_id,
                revision=self.spec.revision,
                dtype=dtype,
                use_safetensors=True,
                trust_remote_code=False,
            )
            .to(self.device)
            .eval()
        )

    def _transcribe_window(self, samples: np.ndarray, language: str) -> str:
        import torch

        assert self._model is not None and self._processor is not None
        if len(samples) < SAMPLE_RATE // 10:
            return ""
        inputs = self._processor(samples, sampling_rate=SAMPLE_RATE, return_tensors="pt")
        inputs = {
            name: value.to(self.device, dtype=self._model.dtype)
            if value.is_floating_point()
            else value.to(self.device)
            for name, value in inputs.items()
        }
        with torch.inference_mode():
            logits = self._model(**inputs).logits
        ids = torch.argmax(logits, dim=-1)
        return str(self._processor.batch_decode(ids, skip_special_tokens=True)[0])

    def unload(self) -> None:
        import torch

        self._model = None
        self._processor = None
        gc.collect()
        if torch.cuda.is_available():
            torch.cuda.empty_cache()
