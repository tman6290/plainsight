"""Open translation models from the model hub, pinned to a commit (S6.5).

Weights load as safetensors with `trust_remote_code` off. Where a model's main
branch holds no safetensors file, the pinned commit is the hub's own conversion
(the "SFconvertbot" pull request on that repo), which holds one.
"""

from __future__ import annotations

import re
from dataclasses import dataclass

from ..asr import base as _asr_base  # noqa: F401  sets HF_DEACTIVATE_ASYNC_LOAD
from .base import Translation

MAX_NEW_TOKENS = 256
# These are sentence models, and a speech model writes no punctuation: a voice
# report arrives as one "sentence" of up to 160 words. Given that, MADLAD-400
# repeated one phrase to MAX_NEW_TOKENS on five of the team's first eight clips
# (6 Dec 2026). A longer sentence is cut into even pieces of this many words
# or fewer. A cut can fall mid-sentence; that costs less than the loop.
MAX_PIECE_WORDS = 25
# No three-token run may return inside one piece's output.
NO_REPEAT_NGRAM = 3
_SENTENCE_END = re.compile(r"(?<=[.!?])\s+")


def split_for_translation(text: str) -> list[str]:
    """Sentences, with each one over MAX_PIECE_WORDS cut into even pieces."""
    pieces: list[str] = []
    for sentence in _SENTENCE_END.split(text.strip()):
        words = sentence.split()
        if len(words) <= MAX_PIECE_WORDS:
            if words:
                pieces.append(sentence)
            continue
        count = -(-len(words) // MAX_PIECE_WORDS)
        size = -(-len(words) // count)
        pieces += [" ".join(words[at : at + size]) for at in range(0, len(words), size)]
    return pieces


@dataclass(frozen=True)
class MtSpec:
    key: str
    family: str  # "marian", "m2m100" or "madlad"
    repo_id: str
    revision: str
    languages: tuple[str, ...]
    licence: str
    note: str = ""


SPECS: tuple[MtSpec, ...] = (
    MtSpec(
        "opus-mt-ha-en",
        "marian",
        "Helsinki-NLP/opus-mt-ha-en",
        "cbcdf9579dd9d8dd6500dd2f5c022abdb5d450d8",
        ("ha",),
        "Apache-2.0",
        "Commit of refs/pr/2 (safetensors conversion by the hub's bot).",
    ),
    MtSpec(
        "opus-mt-yo-en",
        "marian",
        "Helsinki-NLP/opus-mt-yo-en",
        "05d0733fb3c1a6dc2191a5f7b6e7975cc212eba4",
        ("yo",),
        "Apache-2.0",
        "Commit of refs/pr/2 (safetensors conversion by the hub's bot).",
    ),
    MtSpec(
        "opus-mt-ig-en",
        "marian",
        "Helsinki-NLP/opus-mt-ig-en",
        "ddd7747ccc8549f67444c862bb0abb422489d5a8",
        ("ig",),
        "Apache-2.0",
        "Commit of refs/pr/2 (safetensors conversion by the hub's bot).",
    ),
    MtSpec(
        "m2m100-418m",
        "m2m100",
        "facebook/m2m100_418M",
        "ae6407352f7f86e328c0f0678d466fc4246e78b3",
        ("ha", "yo", "ig"),
        "MIT",
        "Commit of refs/pr/27 (safetensors conversion by the hub's bot).",
    ),
    MtSpec(
        "madlad400-3b",
        "madlad",
        "google/madlad400-3b-mt",
        "fa184c675da0b5c9e1c8694fccd4e12e2d422094",
        ("ha", "yo", "ig"),
        "Apache-2.0",
        "11.8 GB download, approved by Tofa on 1 Dec 2026. Runs 4-bit on the GPU.",
    ),
)
BY_KEY = {spec.key: spec for spec in SPECS}


class _Loaded:
    def __init__(self, spec: MtSpec, device: str, half: bool, quant: str = "none") -> None:
        import torch
        from transformers import AutoModelForSeq2SeqLM, AutoTokenizer

        self.spec = spec
        self.device = device
        self.tokenizer = AutoTokenizer.from_pretrained(
            spec.repo_id, revision=spec.revision, trust_remote_code=False
        )
        if quant in ("8bit", "4bit"):
            # Quantised on load (bitsandbytes), GPU only. A large model then fits
            # beside the speech models on one 8 GB card.
            if device != "cuda":
                raise ValueError("a quantised translator needs the GPU")
            from transformers import BitsAndBytesConfig

            # By default the loader leaves T5's `wo` layers and the output layer
            # at full precision, which keeps a 3B model above 5 GB. Skipping only
            # the output layer quantises `wo` as well; the rest loads in half
            # precision. eval/translation checks the quality held.
            config = (
                BitsAndBytesConfig(load_in_8bit=True, llm_int8_skip_modules=["lm_head"])
                if quant == "8bit"
                else BitsAndBytesConfig(
                    load_in_4bit=True,
                    bnb_4bit_quant_type="nf4",
                    bnb_4bit_compute_dtype=torch.float16,
                    llm_int8_skip_modules=["lm_head"],
                )
            )
            self.model = AutoModelForSeq2SeqLM.from_pretrained(
                spec.repo_id,
                revision=spec.revision,
                use_safetensors=True,
                trust_remote_code=False,
                quantization_config=config,
                dtype=torch.float16,
                device_map={"": 0},
            )
            # transformers still holds T5's `wo` layers at full precision (2.2 GB
            # in this model) to guard against overflow in half precision. Halve
            # them here; the comparison in eval/translation shows whether the
            # output suffers.
            for name, module in self.model.named_modules():
                if name.endswith(".wo") and isinstance(module, torch.nn.Linear):
                    module.half()
        else:
            self.model = AutoModelForSeq2SeqLM.from_pretrained(
                spec.repo_id,
                revision=spec.revision,
                use_safetensors=True,
                trust_remote_code=False,
                dtype=torch.float16 if half and device == "cuda" else torch.float32,
            ).to(device)
        self.model.eval()

    def translate(self, sentences: list[str], language: str) -> list[str]:
        import torch

        extra: dict[str, object] = {}
        if self.spec.family == "m2m100":
            self.tokenizer.src_lang = language
            extra["forced_bos_token_id"] = self.tokenizer.get_lang_id("en")
        elif self.spec.family == "madlad":
            sentences = [f"<2en> {sentence}" for sentence in sentences]
        batch = self.tokenizer(
            sentences, return_tensors="pt", padding=True, truncation=True, max_length=256
        ).to(self.device)
        with torch.inference_mode():
            output = self.model.generate(
                **batch,
                num_beams=4,
                max_new_tokens=MAX_NEW_TOKENS,
                no_repeat_ngram_size=NO_REPEAT_NGRAM,
                do_sample=False,
                **extra,
            )
        return [text.strip() for text in self.tokenizer.batch_decode(output, skip_special_tokens=True)]


class HfTranslator:
    """Routes each language to its model. A language with no model passes through."""

    def __init__(
        self,
        keys_by_language: dict[str, str],
        *,
        device: str = "cpu",
        half: bool = False,
        quant: str = "none",
    ) -> None:
        self._keys = dict(keys_by_language)
        self._device = device
        self._half = half
        self._quant = quant
        self._loaded: dict[str, _Loaded] = {}

    def load(self) -> None:
        for key in sorted(set(self._keys.values())):
            if key not in self._loaded:
                self._loaded[key] = _Loaded(BY_KEY[key], self._device, self._half, self._quant)

    def unload(self) -> None:
        self._loaded.clear()

    def loaded_models(self) -> list[dict[str, str]]:
        return [
            {"model_id": item.spec.repo_id, "model_version": item.spec.revision}
            for item in self._loaded.values()
        ]

    def translate(self, text: str, source_language: str) -> Translation | None:
        key = self._keys.get(source_language)
        if key is None:
            return None
        loaded = self._loaded[key]
        sentences = split_for_translation(text)
        if not sentences:
            return None
        english = " ".join(loaded.translate(sentences, source_language))
        return Translation(english, loaded.spec.repo_id, loaded.spec.revision)
