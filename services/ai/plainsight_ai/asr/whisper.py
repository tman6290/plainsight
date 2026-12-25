"""Whisper-family adapter: plain checkpoints, merged fine-tunes and LoRA adapters."""

from __future__ import annotations

import gc

import numpy as np

from ..audio import SAMPLE_RATE
from .base import ModelSpec, SpeechAdapter


class WhisperAdapter(SpeechAdapter):
    """Greedy decoding, no timestamps, one 30 s window at a time.

    Greedy keeps the comparison simple and fast. Beam search may lower error
    rates a little for each Whisper model alike.
    """

    def __init__(
        self, spec: ModelSpec, *, device: str = "cuda", half: bool = True, merge: bool = True
    ) -> None:
        super().__init__(spec, device=device, half=half)
        # merge=False keeps a LoRA adapter apart from its base model, so one copy
        # of the base serves both (see WhisperBaseView). Saves about 1.6 GB.
        self._merge = merge
        self._model = None
        self._processor = None
        self._language_tokens = dict(spec.language_tokens)

    def _load(self) -> None:
        import torch
        from transformers import WhisperForConditionalGeneration, WhisperProcessor

        dtype = torch.float16 if self.half else torch.float32
        base_repo = self.spec.base_repo_id or self.spec.repo_id
        base_revision = self.spec.base_revision or self.spec.revision

        model = WhisperForConditionalGeneration.from_pretrained(
            base_repo,
            revision=base_revision,
            dtype=dtype,
            use_safetensors=True,
            trust_remote_code=False,
        )
        if self.spec.family == "whisper-lora":
            from huggingface_hub import hf_hub_download
            from peft import PeftModel

            # PEFT takes a pickle file when the repository holds no safetensors
            # one. This call fails first, so a pickle never loads (S6.5).
            hf_hub_download(
                self.spec.repo_id, "adapter_model.safetensors", revision=self.spec.revision
            )
            model = PeftModel.from_pretrained(model, self.spec.repo_id, revision=self.spec.revision)
            if self._merge:
                model = model.merge_and_unload()
            # The processor comes from the base model: the adapter adds no token.
            processor_repo, processor_revision = base_repo, base_revision
        else:
            processor_repo, processor_revision = self.spec.repo_id, self.spec.revision

        self._processor = WhisperProcessor.from_pretrained(
            processor_repo, revision=processor_revision, trust_remote_code=False
        )
        self._model = model.to(self.device).eval()

        # A fine-tune may add language tokens (NaijaVox adds <|ig|> and <|pcm|>).
        # Make sure generation knows each token this spec names.
        vocab = self._processor.tokenizer.get_vocab()
        lang_to_id = dict(getattr(self._model.generation_config, "lang_to_id", None) or {})
        for token in self._language_tokens.values():
            if token not in vocab:
                raise RuntimeError(f"{self.spec.repo_id} has no language token {token}")
            lang_to_id.setdefault(token, vocab[token])
        self._model.generation_config.lang_to_id = lang_to_id

    def decode_language(self, language: str) -> str | None:
        """The language token forced for `language`, or None for auto-detect."""
        return self._language_tokens.get(language)

    def _transcribe_window(self, samples: np.ndarray, language: str) -> str:
        return self._generate(samples, self.decode_language(language))

    def _generate(self, samples: np.ndarray, token: str | None) -> str:
        import torch

        assert self._model is not None and self._processor is not None
        features = self._processor.feature_extractor(
            samples, sampling_rate=SAMPLE_RATE, return_tensors="pt", return_attention_mask=True
        )
        input_features = features.input_features.to(self.device, dtype=self._model.dtype)
        attention_mask = features.attention_mask.to(self.device)
        kwargs: dict[str, object] = {
            "task": "transcribe",
            "return_timestamps": False,
            "do_sample": False,
            "num_beams": 1,
            "max_new_tokens": 440,
        }
        if token is not None:
            kwargs["language"] = token
        with torch.inference_mode():
            # By keyword: an unmerged PEFT model accepts no positional input.
            ids = self._model.generate(
                input_features=input_features, attention_mask=attention_mask, **kwargs
            )
        return str(self._processor.tokenizer.batch_decode(ids, skip_special_tokens=True)[0])

    def detect_language(self, samples: np.ndarray, candidates: dict[str, str]) -> str:
        """Pick the likeliest language for a clip from `candidates` (token to code).

        One decoder step: the model scores its language tokens after the start
        token, and the best-scoring candidate wins. Whisper has no token for
        Igbo or Nigerian Pidgin, so a clip in either lands on another code.
        """
        import torch

        assert self._model is not None and self._processor is not None
        tokenizer = self._processor.tokenizer
        vocab = tokenizer.get_vocab()
        ids = {vocab[token]: code for token, code in candidates.items() if token in vocab}
        if not ids:
            raise RuntimeError("no candidate language token exists in this model")
        features = self._processor.feature_extractor(
            samples[: 30 * SAMPLE_RATE], sampling_rate=SAMPLE_RATE, return_tensors="pt"
        )
        input_features = features.input_features.to(self.device, dtype=self._model.dtype)
        start = torch.tensor([[vocab["<|startoftranscript|>"]]], device=self.device)
        # An unmerged PEFT wrapper adds `input_ids=None` to each forward call,
        # which Whisper's decoder rejects beside `decoder_input_ids`. Call the
        # Whisper model inside the wrapper. Its LoRA layers still obey
        # `disable_adapter`.
        unwrap = getattr(self._model, "get_base_model", None)
        model = unwrap() if callable(unwrap) else self._model
        with torch.inference_mode():
            logits = model(input_features=input_features, decoder_input_ids=start).logits[0, -1]
        return ids[max(ids, key=lambda token_id: float(logits[token_id]))]

    def unload(self) -> None:
        import torch

        self._model = None
        self._processor = None
        gc.collect()
        if torch.cuda.is_available():
            torch.cuda.empty_cache()


class WhisperBaseView(SpeechAdapter):
    """The base model inside an unmerged LoRA adapter, with the adapter switched off per call.

    `host` is a WhisperAdapter built with merge=False. This view transcribes
    with the base weights alone, so the base model sits in memory once.
    """

    def __init__(self, host: WhisperAdapter, spec: ModelSpec) -> None:
        super().__init__(spec, device=host.device, half=host.half)
        self._host = host
        self._language_tokens = dict(spec.language_tokens)

    def _load(self) -> None:
        if self._host._model is None:
            raise RuntimeError("load the host adapter first")

    def _transcribe_window(self, samples: np.ndarray, language: str) -> str:
        assert self._host._model is not None
        with self._host._model.disable_adapter():
            return self._host._generate(samples, self._language_tokens.get(language))

    def detect_language(self, samples: np.ndarray, candidates: dict[str, str]) -> str:
        assert self._host._model is not None
        with self._host._model.disable_adapter():
            return self._host.detect_language(samples, candidates)
