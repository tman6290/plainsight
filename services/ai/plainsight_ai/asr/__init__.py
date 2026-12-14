"""Speech-to-text adapters behind one interface.

    adapter = create_adapter("whisper-large-v3-turbo")
    adapter.load()
    adapter.transcribe("clip.webm", "ha")
    # {"text": ..., "model_id": ..., "model_version": ..., "seconds": ...}
"""

from .base import LANGUAGES, ModelSpec, SpeechAdapter, Transcription
from .registry import BY_KEY, SPECS, create_adapter

__all__ = [
    "BY_KEY",
    "LANGUAGES",
    "SPECS",
    "ModelSpec",
    "SpeechAdapter",
    "Transcription",
    "create_adapter",
]
