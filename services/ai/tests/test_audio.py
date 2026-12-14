"""The decode path: WebM/Opus and MP4/AAC both reach 16 kHz mono float32.

Clips are synthetic tones made by ffmpeg in a temporary folder. No recording
sits in git.
"""

from __future__ import annotations

import shutil
import subprocess
import sys
from pathlib import Path

import numpy as np
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from plainsight_ai.audio import (
    SAMPLE_RATE,
    AudioDecodeError,
    decode_to_pcm16k,
    duration_seconds,
)

pytestmark = pytest.mark.skipif(shutil.which("ffmpeg") is None, reason="ffmpeg is not installed")

FORMATS = {
    "webm": ["-c:a", "libopus", "-b:a", "24k", "-f", "webm"],
    "mp4": ["-c:a", "aac", "-b:a", "32k", "-f", "mp4"],
    "wav": ["-c:a", "pcm_s16le", "-f", "wav"],
}


def make_tone(folder: Path, extension: str, seconds: float = 2.0) -> Path:
    target = folder / f"tone.{extension}"
    command = [
        "ffmpeg", "-nostdin", "-hide_banner", "-loglevel", "error", "-y",
        "-f", "lavfi", "-i", f"sine=frequency=440:duration={seconds}:sample_rate=48000",
        "-ac", "2", *FORMATS[extension], str(target),
    ]  # fmt: skip
    subprocess.run(command, check=True, capture_output=True)
    return target


@pytest.mark.parametrize("extension", sorted(FORMATS))
def test_decodes_to_16k_mono_float32(tmp_path: Path, extension: str) -> None:
    samples = decode_to_pcm16k(make_tone(tmp_path, extension))
    assert samples.dtype == np.float32
    assert samples.ndim == 1
    assert abs(duration_seconds(samples) - 2.0) < 0.15
    assert float(np.abs(samples).max()) <= 1.0
    # The tone survives: the strongest frequency is 440 Hz.
    # One second of samples gives bins 1 Hz wide, so the bin index is the frequency.
    spectrum = np.abs(np.fft.rfft(samples[:SAMPLE_RATE]))
    peak_hz = float(np.argmax(spectrum))
    assert abs(peak_hz - 440) < 5


def test_bad_file_raises_without_leaking_the_path(tmp_path: Path) -> None:
    bad = tmp_path / "secret-name.webm"
    bad.write_bytes(b"not audio at all")
    with pytest.raises(AudioDecodeError) as caught:
        decode_to_pcm16k(bad)
    assert "secret-name" not in str(caught.value)
