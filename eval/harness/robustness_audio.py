"""Audio robustness: background noise at set levels and low-bitrate audio.

Each clip is degraded locally, encoded the way the observer app records
(WebM, Opus, mono) and sent to the running AI service as shipped
(`POST /v1/process`). The transcript is scored against the reference with
the bake-off's normaliser, so the clean row matches the bake-off's method.

Conditions:

- `clean`: Opus at 24 kbit/s, the app's setting.
- `noise_20db`, `noise_10db`, `noise_5db`: pink noise mixed in at that
  signal-to-noise ratio, then Opus at 24 kbit/s. Pink noise stands in for a
  street or a crowd; it is not real babble. Each clip's noise is seeded from
  the run seed and the clip id.
- `opus_12k`, `opus_8k`: Opus at 12 and 8 kbit/s, as a poor connection or a
  phone saving data might send.

Clips: the public bake-off clips (FLEURS test split; the Pidgin corpus for
pcm) now, and the test set's voice clips once they exist, kept apart.
Results hold counts only, never a sentence: the Pidgin corpus names real
politicians (`docs/DATASHEET.md`).
"""

from __future__ import annotations

import hashlib
import io
import subprocess
import tempfile
import time
import wave
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import corpora
import httpx
import numpy as np
from metrics import clip_counts
from normalise import normalise

from . import manifest
from .common import Run, bootstrap, interval_or_none, write_result
from .processor import SERVICE_URL

SOURCES = {
    "ha": "fleurs",
    "yo": "fleurs",
    "ig": "fleurs",
    "pcm": "pidgin1",
    "en": "fleurs",
}
CONDITIONS = ("clean", "noise_20db", "noise_10db", "noise_5db", "opus_12k", "opus_8k")
RATE = 16000


@dataclass(frozen=True)
class Clip:
    clip_id: str
    language: str
    group: str  # public | testset
    audio: Path
    reference: str


def _decode(path: Path) -> np.ndarray:
    raw = subprocess.run(
        ["ffmpeg", "-nostdin", "-hide_banner", "-loglevel", "error", "-i", str(path),
         "-ac", "1", "-ar", str(RATE), "-f", "f32le", "-"],
        check=True, capture_output=True,
    ).stdout  # fmt: skip
    return np.frombuffer(raw, dtype=np.float32).astype(np.float64)


def _wav_bytes(samples: np.ndarray) -> bytes:
    pcm = np.clip(samples, -1.0, 1.0)
    out = io.BytesIO()
    with wave.open(out, "wb") as handle:
        handle.setnchannels(1)
        handle.setsampwidth(2)
        handle.setframerate(RATE)
        handle.writeframes((pcm * 32767).astype("<i2").tobytes())
    return out.getvalue()


def _opus(wav: bytes, bitrate: str) -> bytes:
    with tempfile.TemporaryDirectory() as folder:
        source = Path(folder) / "in.wav"
        target = Path(folder) / "out.webm"
        source.write_bytes(wav)
        subprocess.run(
            ["ffmpeg", "-nostdin", "-hide_banner", "-loglevel", "error", "-y", "-i", str(source),
             "-ac", "1", "-ar", "48000", "-c:a", "libopus", "-b:a", bitrate, "-application", "voip",
             "-f", "webm", str(target)],
            check=True, capture_output=True,
        )  # fmt: skip
        return target.read_bytes()


def pink_noise(n: int, rng: np.random.Generator) -> np.ndarray:
    """1/f noise by shaping white noise in the frequency domain, unit RMS."""
    spectrum = np.fft.rfft(rng.standard_normal(n))
    freqs = np.fft.rfftfreq(n)
    freqs[0] = freqs[1] if n > 1 else 1.0
    noise = np.fft.irfft(spectrum / np.sqrt(freqs), n)
    return noise / (np.sqrt(np.mean(noise**2)) or 1.0)


def mix(signal: np.ndarray, snr_db: float, rng: np.random.Generator) -> np.ndarray:
    """Add pink noise so that signal power over noise power is `snr_db`."""
    power = float(np.mean(signal**2)) or 1e-12
    noise = pink_noise(len(signal), rng) * np.sqrt(power / (10 ** (snr_db / 10)))
    mixed = signal + noise
    peak = float(np.max(np.abs(mixed))) or 1.0
    return mixed / peak * 0.9 if peak > 0.99 else mixed


def degrade(clip: Clip, condition: str, seed: int) -> bytes:
    signal = _decode(clip.audio)
    if condition.startswith("noise_"):
        snr = float(condition.removeprefix("noise_").removesuffix("db"))
        digest = hashlib.sha256(f"{seed}:{clip.clip_id}:{condition}".encode()).digest()
        rng = np.random.default_rng(int.from_bytes(digest[:8], "big"))
        return _opus(_wav_bytes(mix(signal, snr, rng)), "24k")
    bitrate = {"clean": "24k", "opus_12k": "12k", "opus_8k": "8k"}[condition]
    return _opus(_wav_bytes(signal), bitrate)


def public_clips(per_language: int) -> list[Clip]:
    clips = []
    for language, source in SOURCES.items():
        references = corpora.read_references(source, language)
        rows = corpora.read_manifest(corpora.manifest_path(source, language))[
            :per_language
        ]
        for row in rows:
            clips.append(
                Clip(
                    str(row["clip_id"]),
                    language,
                    "public",
                    corpora.ensure_audio(row),
                    references[str(row["clip_id"])],
                )
            )
    return clips


def testset_clips(rows: list[manifest.Row]) -> list[Clip]:
    return [
        Clip(r.clip_id, r.language, "testset", r.audio_path, r.reference_transcript)
        for r in rows
        if r.input_mode == "voice"
        and r.audio_path is not None
        and r.audio_path.exists()
        and r.reference_transcript
    ]


def _rate(items: list[tuple[int, int, int, int]], word: bool) -> float | None:
    edits = sum(i[0] if word else i[2] for i in items)
    length = sum(i[1] if word else i[3] for i in items)
    return None if length == 0 else edits / length


def run(
    run_: Run,
    rows: list[manifest.Row],
    *,
    per_language: int = 10,
    url: str = SERVICE_URL,
) -> dict[str, Any]:
    started = time.perf_counter()
    health = httpx.get(f"{url}/v1/health", timeout=10).json()
    clips = public_clips(per_language) + testset_clips(rows)
    counts: dict[tuple[str, str, str], list[tuple[int, int, int, int]]] = {}
    empty: dict[tuple[str, str, str], int] = {}
    with httpx.Client(timeout=600) as client:
        for clip in clips:
            for condition in CONDITIONS:
                audio = degrade(clip, condition, run_.seed)
                answer = client.post(
                    f"{url}/v1/process",
                    data={"language_hint": clip.language},
                    files={"audio": ("clip", audio, "application/octet-stream")},
                )
                answer.raise_for_status()
                heard = str((answer.json().get("transcript") or {}).get("text", ""))
                c = clip_counts(normalise(clip.reference), normalise(heard))
                key = (clip.group, clip.language, condition)
                counts.setdefault(key, []).append(
                    (c.word_edits, c.word_ref, c.char_edits, c.char_ref)
                )
                empty[key] = empty.get(key, 0) + int(not heard.strip())
    table = []
    for group in ("public", "testset"):
        for language in SOURCES:
            for condition in CONDITIONS:
                items = counts.get((group, language, condition), [])
                if not items:
                    continue
                rng = run_.rng(f"audio:{group}:{language}:{condition}")
                table.append(
                    {
                        "group": group,
                        "language": language,
                        "condition": condition,
                        "n": len(items),
                        "wer": interval_or_none(
                            bootstrap(items, lambda s: _rate(list(s), True), rng)
                        ),
                        "cer": interval_or_none(
                            bootstrap(items, lambda s: _rate(list(s), False), rng)
                        ),
                        "empty_transcripts": empty.get((group, language, condition), 0),
                    }
                )
    return write_result(
        "robustness_audio",
        run_,
        status="ok",
        models=[m for m in health.get("models", []) if m.get("stage") == "speech"],
        data={
            "conditions": list(CONDITIONS),
            "noise": "Pink noise, seeded per clip; signal-to-noise ratio over the whole clip.",
            "clips": f"First {per_language} clips per language of the bake-off manifests; the test set's voice clips when present.",
            "rows": table,
        },
        seconds=time.perf_counter() - started,
        note=""
        if testset_clips(rows)
        else "Public clips only; the recorded test-set clips did not run through this suite.",
    )
