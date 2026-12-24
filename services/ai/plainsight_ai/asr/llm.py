"""Speech encoder with a language-model decoder: Omnilingual ASR, LLM variants."""

from __future__ import annotations

import gc

import numpy as np

from ..audio import SAMPLE_RATE
from .base import SpeechAdapter

# The language-and-script codes the model was trained with. "Without a language"
# is a separate mode that its card says transcribes less well.
_LANGUAGE_CODES = {
    "ha": "hau_Latn",
    "yo": "yor_Latn",
    "ig": "ibo_Latn",
    "pcm": "pcm_Latn",
    "en": "eng_Latn",
}

# A 15 s piece holds about 50 words. The cap stops a decoder that loops.
MAX_NEW_TOKENS = 256


class SpeechLlmAdapter(SpeechAdapter):
    """Greedy decoding with the language named in the prompt.

    The encoder is the same family as the CTC models, so recordings are cut the
    same way: at pauses, into pieces of 15 s or less. That keeps the comparison
    between the two decoders fair.
    """

    window_seconds = 15
    pause_split = True

    _model = None
    _processor = None

    def decode_language(self, language: str) -> str | None:
        return _LANGUAGE_CODES.get(language)

    def _load(self) -> None:
        import torch
        from transformers import AutoModelForMultimodalLM, AutoProcessor

        dtype = torch.float16 if self.half else torch.float32
        self._processor = AutoProcessor.from_pretrained(
            self.spec.repo_id, revision=self.spec.revision, trust_remote_code=False
        )
        self._model = (
            AutoModelForMultimodalLM.from_pretrained(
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
        inputs = self._processor.apply_transcription_request(
            samples, language=self.decode_language(language)
        ).to(self.device, dtype=self._model.dtype)
        with torch.inference_mode():
            output = self._model.generate(
                **inputs, max_new_tokens=MAX_NEW_TOKENS, do_sample=False, num_beams=1
            )
        generated = output[:, inputs["input_ids"].shape[1] :]
        return str(self._processor.decode(generated, skip_special_tokens=True)[0])

    def unload(self) -> None:
        import torch

        self._model = None
        self._processor = None
        gc.collect()
        if torch.cuda.is_available():
            torch.cuda.empty_cache()
