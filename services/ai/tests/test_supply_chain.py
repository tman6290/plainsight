"""S6.5: no model loads from a pickle file. S9.1: each Python requirement carries an exact version."""

from __future__ import annotations

import re
import sys
from pathlib import Path

import huggingface_hub
import peft
import pytest
import transformers

ROOT = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(ROOT / "services" / "ai"))

from plainsight_ai.asr import registry


def test_a_lora_adapter_without_safetensors_weights_does_not_load(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    key = next(k for k, spec in registry.BY_KEY.items() if spec.family == "whisper-lora")
    spec = registry.BY_KEY[key]
    asked: list[tuple[str, str, str]] = []

    def missing(repo_id: str, filename: str, *, revision: str) -> str:
        asked.append((repo_id, filename, revision))
        raise FileNotFoundError(filename)

    def never(*_args: object, **_kwargs: object) -> None:
        pytest.fail("PEFT was asked to load an adapter with no safetensors file")

    monkeypatch.setattr(
        transformers.WhisperForConditionalGeneration, "from_pretrained", lambda *_a, **_k: object()
    )
    monkeypatch.setattr(huggingface_hub, "hf_hub_download", missing)
    monkeypatch.setattr(peft.PeftModel, "from_pretrained", never)
    with pytest.raises(FileNotFoundError):
        registry.create_adapter(key, device="cpu", half=False).load()
    assert asked == [(spec.repo_id, "adapter_model.safetensors", spec.revision)]


@pytest.mark.parametrize("name", ["services/ai/requirements.txt", "eval/requirements.txt"])
def test_each_requirement_carries_an_exact_version(name: str) -> None:
    lines = (ROOT / name).read_text(encoding="utf-8").splitlines()
    packages = [line for line in lines if line.strip() and not line.startswith("#")]
    assert packages
    assert [p for p in packages if not re.fullmatch(r"[A-Za-z0-9_.-]+==[0-9][0-9A-Za-z.]*", p)] == []
