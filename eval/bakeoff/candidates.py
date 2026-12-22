"""Bake-off candidates that the model service does not know yet (prompt 12).

`services/ai/plainsight_ai/asr/registry.py` lists the models the service may
load. A model moves there only after Tofa picks it from RESULTS.md. Until then
its pin lives here, under the same rules: a full commit hash, safetensors only,
`trust_remote_code=False`, and a row in CANDIDATES.md.
"""

from __future__ import annotations

from plainsight_ai.asr import SPECS, SpeechAdapter, create_adapter
from plainsight_ai.asr.base import ModelSpec
from plainsight_ai.asr.llm import SpeechLlmAdapter

CANDIDATES: tuple[ModelSpec, ...] = (
    ModelSpec(
        key="omniasr-llm-300m",
        family="speech-llm",
        repo_id="hf-audio/omniasr-llm-300m-v2",
        revision="5f8ae505a4872fdea051017b8d15ba35adefe353",
        languages=("ha", "yo", "ig"),
        licence="Apache-2.0",
        note="Meta Omnilingual ASR, LLM decoder, 1.6B parameters. Language named in the prompt.",
    ),
    ModelSpec(
        key="omniasr-llm-1b",
        family="speech-llm",
        repo_id="hf-audio/omniasr-llm-1b-v2",
        revision="c1cfc34cf1a37a0e984299d5f079cced85daea57",
        languages=("ha", "yo", "ig"),
        licence="Apache-2.0",
        note="Meta Omnilingual ASR, LLM decoder, 2.3B parameters. Language named in the prompt.",
    ),
)

ALL_SPECS: tuple[ModelSpec, ...] = (
    *SPECS,
    *(c for c in CANDIDATES if c.key not in {spec.key for spec in SPECS}),
)


def create(key: str, *, device: str = "cuda", half: bool = True) -> SpeechAdapter:
    """The adapter for a registry model or a candidate."""
    for spec in CANDIDATES:
        if spec.key == key:
            return SpeechLlmAdapter(spec, device=device, half=half)
    return create_adapter(key, device=device, half=half)
