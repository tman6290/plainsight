"""Decode any supported recording to 16 kHz mono float32 with ffmpeg.

The observer app sends WebM/Opus (Chrome, and Safari on iOS 26) or MP4/AAC
(older Safari). Public corpora hold WAV. One decode path serves all of them, so
each model hears the same samples.
"""

from __future__ import annotations

import subprocess
from pathlib import Path

import numpy as np

SAMPLE_RATE = 16_000
# A two-minute clip decodes in well under a second. A file that takes this long is hostile or broken.
DECODE_TIMEOUT_SECONDS = 30


class AudioDecodeError(RuntimeError):
    """ffmpeg could not decode the file. The message carries no file path."""


def decode_to_pcm16k(path: str | Path, *, ffmpeg: str = "ffmpeg") -> np.ndarray:
    """Return the audio at `path` as mono float32 samples at 16 kHz, in [-1, 1]."""
    command = [
        ffmpeg,
        "-nostdin",
        "-hide_banner",
        "-loglevel",
        "error",
        # Local files only (S6.4): a crafted container cannot make ffmpeg fetch a URL.
        "-protocol_whitelist",
        "file,pipe",
        "-i",
        str(path),
        "-vn",
        "-ac",
        "1",
        "-ar",
        str(SAMPLE_RATE),
        "-f",
        "f32le",
        "-",
    ]
    try:
        done = subprocess.run(
            command, capture_output=True, check=False, timeout=DECODE_TIMEOUT_SECONDS
        )
    except FileNotFoundError as error:
        raise AudioDecodeError("ffmpeg is not on the PATH") from error
    except subprocess.TimeoutExpired as error:
        raise AudioDecodeError("ffmpeg ran past its time limit") from error
    if done.returncode != 0 or not done.stdout:
        # No path and no ffmpeg output in the message: logs carry no audio path.
        raise AudioDecodeError(f"ffmpeg failed with exit code {done.returncode}")
    return np.frombuffer(done.stdout, dtype=np.float32).copy()


def split_at_pauses(samples: np.ndarray, max_seconds: float) -> list[np.ndarray]:
    """Cut `samples` into pieces of `max_seconds` or less, each cut at a pause.

    A cut falls on the quietest 200 ms in the second half of the allowed span,
    so it lands between words where the speaker pauses and no piece is shorter
    than half the span. The pieces join back to the input with no overlap.
    """
    limit = int(max_seconds * SAMPLE_RATE)
    floor = limit // 2
    frame = SAMPLE_RATE // 50  # 20 ms
    smooth = np.ones(10) / 10  # 200 ms
    pieces: list[np.ndarray] = []
    position = 0
    while len(samples) - position > limit:
        remaining = len(samples) - position
        # Leave at least half a span for the piece that follows.
        upper = min(limit, remaining - floor)
        region = samples[position + floor : position + upper]
        usable = len(region) - len(region) % frame
        if usable < frame * len(smooth):
            cut = position + upper
        else:
            energy = np.sqrt(
                np.mean(np.square(region[:usable].astype(np.float64).reshape(-1, frame)), axis=1)
            )
            quietest = int(np.argmin(np.convolve(energy, smooth, mode="valid")))
            cut = position + floor + (quietest + len(smooth) // 2) * frame
        pieces.append(samples[position:cut])
        position = cut
    pieces.append(samples[position:])
    return pieces


def duration_seconds(samples: np.ndarray) -> float:
    return float(len(samples)) / SAMPLE_RATE
