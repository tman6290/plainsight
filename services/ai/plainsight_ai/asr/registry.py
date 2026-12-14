"""Speech models the service knows, each pinned to a commit on the model hub.

`eval/bakeoff/CANDIDATES.md` records the licence check behind each entry. A
model enters this list only after that check.
"""

from __future__ import annotations

from .base import ModelSpec, SpeechAdapter

_WHISPER_TOKENS = (("ha", "<|ha|>"), ("yo", "<|yo|>"), ("en", "<|en|>"))

SPECS: tuple[ModelSpec, ...] = (
    ModelSpec(
        key="whisper-large-v3",
        family="whisper",
        repo_id="openai/whisper-large-v3",
        revision="06f233fe06e710322aca913c1bc4249a0d71fce1",
        languages=("ha", "yo", "ig", "pcm", "en"),
        licence="Apache-2.0",
        # Whisper has no Igbo token: the model detects the language itself.
        # It has no Pidgin token either: Pidgin is decoded as English.
        language_tokens=(*_WHISPER_TOKENS, ("pcm", "<|en|>")),
        note="The floor. No Igbo or Pidgin token.",
    ),
    ModelSpec(
        key="whisper-large-v3-turbo",
        family="whisper",
        repo_id="openai/whisper-large-v3-turbo",
        revision="41f01f3fe87f28c78e2fbf8b568835947dd65ed9",
        languages=("ha", "yo", "ig", "pcm", "en"),
        licence="MIT",
        language_tokens=(*_WHISPER_TOKENS, ("pcm", "<|en|>")),
        note="Smaller decoder. No Igbo or Pidgin token.",
    ),
    ModelSpec(
        key="whisper-pidgin-v1",
        family="whisper-lora",
        repo_id="michaelodafe/whisper-pidgin-v1",
        revision="a27e168161a2d6f12bb3e71ad9eafcd37067872b",
        base_repo_id="openai/whisper-large-v3-turbo",
        base_revision="41f01f3fe87f28c78e2fbf8b568835947dd65ed9",
        languages=("pcm",),
        licence="MIT",
        language_tokens=(("pcm", "<|en|>"),),
        note="LoRA adapter on whisper-large-v3-turbo, merged at load.",
    ),
    ModelSpec(
        key="obum-whisper-medium-pcm",
        family="whisper",
        repo_id="Mansa-Labs/obum-whisper-medium-nigerian-pidgin",
        revision="a111adbc2488aa928762db869a74739d75a938ba",
        languages=("pcm",),
        licence="CC-BY-4.0",
        language_tokens=(("pcm", "<|en|>"),),
        note="Whisper medium fine-tune on nigerian-pidgin-1.0.",
    ),
    ModelSpec(
        key="omniasr-ctc-300m",
        family="ctc",
        repo_id="hf-audio/omniasr-ctc-300m-v2",
        revision="fb9c4942543c9f3dbfa09df7d448618dd47cd1b5",
        languages=("ha", "yo", "ig", "pcm", "en"),
        licence="Apache-2.0",
        note="Meta Omnilingual ASR, CTC, 325M parameters.",
    ),
    ModelSpec(
        key="omniasr-ctc-1b",
        family="ctc",
        repo_id="hf-audio/omniasr-ctc-1b-v2",
        revision="9e5b822cfca5bdbb03d8a0d42ff736189e15f5b2",
        languages=("ha", "yo", "ig", "pcm", "en"),
        licence="Apache-2.0",
        note="Meta Omnilingual ASR, CTC, 975M parameters.",
    ),
)

BY_KEY: dict[str, ModelSpec] = {spec.key: spec for spec in SPECS}


def create_adapter(key: str, *, device: str = "cuda", half: bool = True) -> SpeechAdapter:
    """Build the adapter for a registry key. The model loads on `adapter.load()`."""
    spec = BY_KEY[key]
    if spec.family in ("whisper", "whisper-lora"):
        from .whisper import WhisperAdapter

        return WhisperAdapter(spec, device=device, half=half)
    if spec.family == "ctc":
        from .ctc import CtcAdapter

        return CtcAdapter(spec, device=device, half=half)
    raise ValueError(f"unknown model family {spec.family!r}")
