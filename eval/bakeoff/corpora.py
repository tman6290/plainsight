"""Public test corpora: download a pinned test split, sample clips, write a manifest.

Audio and reference sentences land in a cache folder outside the repo. The repo
holds manifests only: clip id, where the clip sits in the corpus, and a SHA-256
of the audio bytes, so a second machine can prove it scored the same clips.

Why no sentence enters git: the Pidgin corpus is read news. Its sentences name
real politicians and parties and repeat allegations about named people. The
project keeps such text out of its repo (docs/RED_LINES.md).
"""

from __future__ import annotations

import hashlib
import json
import os
import random
import subprocess
from dataclasses import dataclass
from pathlib import Path

HERE = Path(__file__).resolve().parent
MANIFEST_DIR = HERE / "manifests"
SEED = 20261130
CLIPS_PER_LANGUAGE = 100

# The observer app records Opus at 24 kbit/s (apps/observer/src/lib/recorder.ts).
OPUS_BITRATE = "24k"


@dataclass(frozen=True)
class CorpusSpec:
    key: str  # short name used in file names
    repo_id: str
    revision: str  # full commit hash of the dataset repo
    language: str
    file_prefix: str  # test-split parquet files start with this path
    id_column: str
    text_column: str
    licence: str
    note: str = ""


CORPORA: tuple[CorpusSpec, ...] = (
    CorpusSpec(
        key="fleurs",
        repo_id="google/fleurs",
        revision="70bb2e84b976b7e960aa89f1c648e09c59f894dd",
        language="ha",
        file_prefix="parquet-data/ha_ng/test-",
        id_column="id",
        text_column="raw_transcription",
        licence="CC-BY-4.0",
    ),
    CorpusSpec(
        key="fleurs",
        repo_id="google/fleurs",
        revision="70bb2e84b976b7e960aa89f1c648e09c59f894dd",
        language="yo",
        file_prefix="parquet-data/yo_ng/test-",
        id_column="id",
        text_column="raw_transcription",
        licence="CC-BY-4.0",
    ),
    CorpusSpec(
        key="fleurs",
        repo_id="google/fleurs",
        revision="70bb2e84b976b7e960aa89f1c648e09c59f894dd",
        language="ig",
        file_prefix="parquet-data/ig_ng/test-",
        id_column="id",
        text_column="raw_transcription",
        licence="CC-BY-4.0",
    ),
    CorpusSpec(
        key="fleurs",
        repo_id="google/fleurs",
        revision="70bb2e84b976b7e960aa89f1c648e09c59f894dd",
        language="en",
        file_prefix="parquet-data/en_us/test-",
        id_column="id",
        text_column="raw_transcription",
        licence="CC-BY-4.0",
        note="American accent. A stand-in until the team's own English clips arrive.",
    ),
    CorpusSpec(
        key="pidgin1",
        repo_id="asr-nigerian-pidgin/nigerian-pidgin-1.0",
        revision="87c615091844ac1b44b91d8831683641b02df447",
        language="pcm",
        file_prefix="data/test-",
        id_column="filename",
        text_column="sentence",
        licence="CC-BY-4.0",
    ),
)


def cache_dir() -> Path:
    """Folder for extracted audio, outside the repo."""
    override = os.environ.get("PLAINSIGHT_BAKEOFF_CACHE")
    root = Path(override) if override else Path.home() / ".cache" / "plainsight-bakeoff"
    root.mkdir(parents=True, exist_ok=True)
    return root


def manifest_path(source: str, language: str) -> Path:
    return MANIFEST_DIR / f"{source}_{language}.jsonl"


def read_manifest(path: Path) -> list[dict[str, object]]:
    with path.open(encoding="utf-8") as handle:
        return [json.loads(line) for line in handle if line.strip()]


def write_manifest(path: Path, rows: list[dict[str, object]]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8", newline="\n") as handle:
        for row in rows:
            handle.write(json.dumps(row, ensure_ascii=False, sort_keys=True) + "\n")


def references_path(source: str, language: str) -> Path:
    folder = cache_dir() / "references"
    folder.mkdir(parents=True, exist_ok=True)
    return folder / f"{source}_{language}.json"


def read_references(source: str, language: str) -> dict[str, str]:
    path = references_path(source, language)
    if not path.exists():
        raise FileNotFoundError(
            f"no reference sentences for {source} {language} in the cache; run `run.py --force-fetch`"
        )
    with path.open(encoding="utf-8") as handle:
        return dict(json.load(handle))


def write_references(source: str, language: str, references: dict[str, str]) -> None:
    with references_path(source, language).open("w", encoding="utf-8", newline="\n") as handle:
        json.dump(references, handle, ensure_ascii=False, indent=1, sort_keys=True)


def audio_path(source: str, clip_id: str, suffix: str) -> Path:
    safe = "".join(ch if ch.isalnum() or ch in "-_." else "_" for ch in clip_id)
    folder = cache_dir() / "audio" / source
    folder.mkdir(parents=True, exist_ok=True)
    return folder / f"{safe}{suffix}"


def _suffix_for(name: str | None, data: bytes) -> str:
    if name and "." in name:
        return "." + name.rsplit(".", 1)[1].lower()
    if data[:4] == b"RIFF":
        return ".wav"
    if data[:4] == b"fLaC":
        return ".flac"
    if data[:4] == b"OggS":
        return ".ogg"
    return ".bin"


def fetch(spec: CorpusSpec, *, clips: int = CLIPS_PER_LANGUAGE, seed: int = SEED) -> Path:
    """Download the pinned test split, sample `clips` rows, write audio and manifest.

    The sample is a seeded draw over the rows sorted by id, so the order of the
    files on the hub cannot change it.
    """
    import pyarrow.parquet as pq
    from huggingface_hub import HfApi, hf_hub_download

    files = sorted(
        name
        for name in HfApi().list_repo_files(
            spec.repo_id, revision=spec.revision, repo_type="dataset"
        )
        if name.startswith(spec.file_prefix) and name.endswith(".parquet")
    )
    if not files:
        raise RuntimeError(f"no test parquet under {spec.file_prefix} in {spec.repo_id}")

    index: list[tuple[str, str, int]] = []  # (id, file, row number)
    local: dict[str, str] = {}
    for name in files:
        local[name] = hf_hub_download(
            spec.repo_id, name, revision=spec.revision, repo_type="dataset"
        )
        ids = pq.read_table(local[name], columns=[spec.id_column])[spec.id_column].to_pylist()
        index.extend((str(value), name, row) for row, value in enumerate(ids))

    # FLEURS repeats a sentence id across speakers, so the row position breaks ties.
    index.sort()
    chosen = sorted(random.Random(seed).sample(range(len(index)), min(clips, len(index))))

    by_file: dict[str, list[tuple[int, int]]] = {}
    for position in chosen:
        _, name, row = index[position]
        by_file.setdefault(name, []).append((row, position))

    rows: list[dict[str, object]] = []
    references: dict[str, str] = {}
    for name, wanted in by_file.items():
        table = pq.read_table(local[name], columns=[spec.id_column, spec.text_column, "audio"])
        for row, position in wanted:
            record = table.slice(row, 1).to_pylist()[0]
            audio = record["audio"]
            data: bytes = audio["bytes"]
            clip_id = f"{spec.key}-{spec.language}-{position:05d}"
            target = audio_path(f"{spec.key}_{spec.language}", clip_id, _suffix_for(audio.get("path"), data))
            target.write_bytes(data)
            references[clip_id] = record[spec.text_column]
            rows.append(
                {
                    "clip_id": clip_id,
                    "language": spec.language,
                    "source": spec.key,
                    "corpus": spec.repo_id,
                    "corpus_revision": spec.revision,
                    "split": "test",
                    "corpus_file": name,
                    "corpus_row": row,
                    "corpus_id": str(record[spec.id_column]),
                    "audio_file": target.name,
                    "audio_sha256": hashlib.sha256(data).hexdigest(),
                    "licence": spec.licence,
                }
            )
    rows.sort(key=lambda r: str(r["clip_id"]))
    path = manifest_path(spec.key, spec.language)
    write_manifest(path, rows)
    write_references(spec.key, spec.language, references)
    return path


def ensure_audio(row: dict[str, object]) -> Path:
    """Path of a manifest row's audio in the cache. Fails if the bytes differ."""
    source = f"{row['source']}_{row['language']}"
    path = cache_dir() / "audio" / source / str(row["audio_file"])
    if not path.exists():
        raise FileNotFoundError(
            f"clip {row['clip_id']} is not in the cache; run `run.py --fetch` first"
        )
    return path


def verify_audio(row: dict[str, object]) -> bool:
    digest = hashlib.sha256(ensure_audio(row).read_bytes()).hexdigest()
    return digest == row["audio_sha256"]


def opus_copy(row: dict[str, object], *, ffmpeg: str = "ffmpeg") -> Path:
    """Re-encode a clip the way the observer app sends it: WebM, Opus, 24 kbit/s, mono.

    This copies the codec step of the capture path. It does not copy a phone
    microphone, a noisy street or a spontaneous speaker.
    """
    original = ensure_audio(row)
    folder = cache_dir() / "audio" / f"{row['source']}_{row['language']}_opus24"
    folder.mkdir(parents=True, exist_ok=True)
    target = folder / (original.stem + ".webm")
    if target.exists() and target.stat().st_size > 0:
        return target
    command = [
        ffmpeg, "-nostdin", "-hide_banner", "-loglevel", "error", "-y",
        "-i", str(original),
        "-ac", "1", "-ar", "48000",
        "-c:a", "libopus", "-b:a", OPUS_BITRATE, "-application", "voip",
        "-f", "webm", str(target),
    ]  # fmt: skip
    subprocess.run(command, check=True, capture_output=True)
    return target
