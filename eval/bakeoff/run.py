"""Speech bake-off: one command from public test clips to RESULTS.md.

    python eval/bakeoff/run.py

does three things, each skipped when its output already exists:

1. fetch   Download the pinned public test splits, sample 100 clips per language
           with a fixed seed, and write `manifests/*.jsonl`.
2. score   Run each model in the registry on each language its card claims, on
           the clean clips and on a WebM/Opus 24 kbit/s copy of them. One JSON
           file per model, language and variant lands in `results/`: per-clip
           edit counts and timings, no text. The transcripts and the reference
           sentences stay in the cache folder, outside git.
3. report  Build RESULTS.md from `results/*.json`, and the worst-transcript
           list (not in git) from the cached transcripts.

Run it from the `eval/.venv` environment (`eval/requirements.txt`). ffmpeg must
be on the PATH. Models download to the Hugging Face cache on first use.
"""

from __future__ import annotations

import argparse
import csv
import hashlib
import json
import platform
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
REPO = HERE.parents[1]
RESULTS_DIR = HERE / "results"
sys.path.insert(0, str(HERE))
sys.path.insert(0, str(REPO / "services" / "ai"))

import corpora
import report

VARIANTS = ("clean", "opus24")
SCHEMA_VERSION = 1


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        prog="run.py",
        description=__doc__,
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog=(
            "Reproduce the table from scratch:  python eval/bakeoff/run.py --force\n"
            "Rebuild RESULTS.md from stored results only:  python eval/bakeoff/run.py --report-only\n"
            "The seed is fixed in corpora.py (SEED) and metrics.py; no flag changes it."
        ),
    )
    parser.add_argument("--models", help="comma-separated registry keys (default: all)")
    parser.add_argument("--languages", help="comma-separated codes from ha,yo,ig,pcm,en")
    parser.add_argument(
        "--variants", default=",".join(VARIANTS), help="clean, opus24 or both (default: both)"
    )
    parser.add_argument("--limit", type=int, help="score the first N clips only (smoke test)")
    parser.add_argument(
        "--window-seconds",
        type=int,
        help="cut the audio into pieces of this length at most, in place of the model's own setting, "
        "and write to results/window-<N>s/. The main results and RESULTS.md stay as they are",
    )
    parser.add_argument("--sources", help="comma-separated: fleurs, pidgin1, testset (default: all)")
    parser.add_argument(
        "--testset",
        type=Path,
        default=REPO / "data" / "testset",
        help="folder with the team's manifest.csv and audio/ (default: data/testset). The public "
        "manifest withholds the reference transcripts, so scoring needs the private copy",
    )
    parser.add_argument("--device", default="cuda", choices=("cuda", "cpu"))
    parser.add_argument("--full-precision", action="store_true", help="float32 instead of float16")
    parser.add_argument("--force", action="store_true", help="redo results that already exist")
    parser.add_argument("--fetch-only", action="store_true", help="stop after step 1")
    parser.add_argument("--force-fetch", action="store_true", help="extract the clips again")
    parser.add_argument(
        "--rescore",
        action="store_true",
        help="rebuild results/*.json from the cached transcripts (after a normalisation change)",
    )
    parser.add_argument("--report-only", action="store_true", help="run step 3 only")
    parser.add_argument("--list", action="store_true", help="list models and corpora, then exit")
    return parser.parse_args(argv)


def split_arg(value: str | None) -> list[str] | None:
    return [part.strip() for part in value.split(",") if part.strip()] if value else None


def load_sources(
    languages: list[str] | None, testset: Path
) -> dict[tuple[str, str], list[dict[str, object]]]:
    """Manifests by (source, language): public corpora, then the team's own clips."""
    sources: dict[tuple[str, str], list[dict[str, object]]] = {}
    for path in sorted(corpora.MANIFEST_DIR.glob("*.jsonl")):
        rows = corpora.read_manifest(path)
        if rows:
            key = (str(rows[0]["source"]), str(rows[0]["language"]))
            if languages is None or key[1] in languages:
                references = corpora.read_references(*key)
                sources[key] = [
                    {**row, "reference": references[str(row["clip_id"])]} for row in rows
                ]
    for (source, language), rows in load_testset(testset).items():
        if languages is None or language in languages:
            sources[(source, language)] = rows
    return sources


def load_testset(testset: Path) -> dict[tuple[str, str], list[dict[str, object]]]:
    """Voice rows of the team's manifest.csv whose audio and reference sit on this machine."""
    manifest = testset / "manifest.csv"
    grouped: dict[tuple[str, str], list[dict[str, object]]] = {}
    if not manifest.exists():
        return grouped
    with manifest.open(encoding="utf-8", newline="") as handle:
        for row in csv.DictReader(handle):
            # The manifest writes paths as audio/<name>.
            audio = testset / "audio" / Path(row.get("audio_file") or "").name
            if row.get("input_mode") != "voice" or not row.get("audio_file") or not audio.is_file():
                continue
            if not (row.get("reference_transcript") or "").strip():
                print(f"[testset] {row['clip_id']} skipped: no reference transcript", flush=True)
                continue
            grouped.setdefault(("testset", row["language"]), []).append(
                {
                    "clip_id": row["clip_id"],
                    "language": row["language"],
                    "source": "testset",
                    "reference": row["reference_transcript"],
                    "audio_abspath": str(audio),
                    "audio_sha256": hashlib.sha256(audio.read_bytes()).hexdigest(),
                }
            )
    return grouped


def clip_path(row: dict[str, object], variant: str) -> Path:
    if "audio_abspath" in row:
        return Path(str(row["audio_abspath"]))
    return corpora.opus_copy(row) if variant == "opus24" else corpora.ensure_audio(row)


def result_path(model: str, source: str, language: str, variant: str) -> Path:
    return RESULTS_DIR / f"{model}__{source}__{language}__{variant}.json"


def raw_dir() -> Path:
    """Transcripts with their reference sentences: in the cache, never in git."""
    folder = corpora.cache_dir() / ("raw-smoke" if RESULTS_DIR.name == "smoke" else "raw")
    if RESULTS_DIR.name.startswith("window-"):
        folder = folder / RESULTS_DIR.name
    folder.mkdir(parents=True, exist_ok=True)
    return folder


def write_json(path: Path, payload: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8", newline="\n") as handle:
        json.dump(payload, handle, ensure_ascii=False, indent=1)
        handle.write("\n")


def write_result(name: str, payload: dict) -> None:
    """Keep the transcripts in the cache and write the scored, text-free file to results/."""
    write_json(raw_dir() / name, payload)
    scored = {**payload, "clips": report.count_clips(payload["clips"], payload["language"])}
    write_json(RESULTS_DIR / name, scored)


def weight_hashes(spec: object) -> list[dict[str, object]]:
    """SHA-256 of each weight file the model loaded, read from the local cache (S6.5)."""
    from huggingface_hub import scan_cache_dir

    wanted = {(spec.repo_id, spec.revision)}  # type: ignore[attr-defined]
    if spec.base_repo_id:  # type: ignore[attr-defined]
        wanted.add((spec.base_repo_id, spec.base_revision))  # type: ignore[attr-defined]
    found: list[dict[str, object]] = []
    for repo in scan_cache_dir().repos:
        for revision in repo.revisions:
            if (repo.repo_id, revision.commit_hash) not in wanted:
                continue
            for file in revision.files:
                if file.file_name.endswith(".safetensors"):
                    digest = hashlib.sha256()
                    with open(file.file_path, "rb") as handle:
                        for block in iter(lambda: handle.read(1 << 22), b""):
                            digest.update(block)
                    found.append(
                        {
                            "repo_id": repo.repo_id,
                            "revision": revision.commit_hash,
                            "file": file.file_name,
                            "bytes": file.size_on_disk,
                            "sha256": digest.hexdigest(),
                        }
                    )
    return sorted(found, key=lambda item: (str(item["repo_id"]), str(item["file"])))


def score_model(key: str, jobs: list[tuple[str, str, str]], sources, args) -> None:
    """Load one model, run its jobs, write one results file per job."""
    import numpy as np
    import torch
    import transformers
    from candidates import create
    from plainsight_ai.audio import SAMPLE_RATE, decode_to_pcm16k, duration_seconds

    on_gpu = args.device == "cuda"
    if on_gpu:
        torch.cuda.empty_cache()
        torch.cuda.reset_peak_memory_stats()
    adapter = create(key, device=args.device, half=not args.full_precision)
    if args.window_seconds:
        adapter.window_seconds = args.window_seconds
    spec = adapter.spec
    print(f"[{key}] loading {spec.repo_id}@{spec.revision[:8]}", flush=True)
    adapter.load()
    hashes = weight_hashes(spec)
    # One second of silence warms the GPU kernels up, outside the timings.
    adapter.transcribe_samples(np.zeros(SAMPLE_RATE, dtype=np.float32), jobs[0][1])

    for source, language, variant in jobs:
        rows = sources[(source, language)]
        if args.limit:
            rows = rows[: args.limit]
        clips = []
        for row in rows:
            samples = decode_to_pcm16k(clip_path(row, variant))
            out = adapter.transcribe_samples(samples, language)
            clips.append(
                {
                    "clip_id": row["clip_id"],
                    "reference": row["reference"],
                    "hypothesis": out["text"],
                    "audio_seconds": round(duration_seconds(samples), 3),
                    "seconds": round(out["seconds"], 4),
                }
            )
        decode_language = getattr(adapter, "decode_language", lambda _: None)(language)
        payload = {
            "schema_version": SCHEMA_VERSION,
            "model_key": key,
            "model_id": spec.repo_id,
            "model_version": spec.model_version,
            "model_family": spec.family,
            "model_licence": spec.licence,
            "licence_status": spec.licence_status,
            "model_note": spec.note,
            "weights": hashes,
            "source": source,
            "language": language,
            "variant": variant,
            "decode_language": decode_language,
            "decoding": (
                f"greedy, {adapter.window_seconds:g} s windows"
                + (" cut at pauses" if adapter.pause_split else "")
            ),
            "device": args.device,
            "gpu": torch.cuda.get_device_name(0) if on_gpu else None,
            "precision": "float32" if args.full_precision or not on_gpu else "float16",
            "load_seconds": round(adapter.load_seconds, 2),
            "peak_vram_mb": round(torch.cuda.max_memory_allocated() / 2**20) if on_gpu else None,
            "peak_vram_reserved_mb": (
                round(torch.cuda.max_memory_reserved() / 2**20) if on_gpu else None
            ),
            "limit": args.limit,
            "seed": corpora.SEED,
            "versions": {
                "python": platform.python_version(),
                "torch": torch.__version__,
                "transformers": transformers.__version__,
            },
            "clips": clips,
        }
        write_result(result_path(key, source, language, variant).name, payload)
        audio = sum(c["audio_seconds"] for c in clips)
        spent = sum(c["seconds"] for c in clips)
        print(
            f"[{key}] {source} {language} {variant}: {len(clips)} clips, "
            f"RTF {spent / audio if audio else 0:.3f}",
            flush=True,
        )
    adapter.unload()


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)
    global RESULTS_DIR
    if args.window_seconds:
        RESULTS_DIR = HERE / "results" / f"window-{args.window_seconds}s"
    if args.limit:
        # A smoke run writes beside the evidence, never into it.
        RESULTS_DIR = HERE / "smoke"
    languages = split_arg(args.languages)
    variants = split_arg(args.variants) or list(VARIANTS)

    from candidates import ALL_SPECS

    model_keys = split_arg(args.models) or [spec.key for spec in ALL_SPECS]
    specs = {spec.key: spec for spec in ALL_SPECS}
    unknown = [key for key in model_keys if key not in specs]
    if unknown:
        print(f"unknown model key: {', '.join(unknown)}", file=sys.stderr)
        return 2

    if args.list:
        for spec in ALL_SPECS:
            print(f"{spec.key:28} {spec.repo_id}@{spec.revision[:8]}  {','.join(spec.languages)}")
        for corpus in corpora.CORPORA:
            print(f"{corpus.key + '_' + corpus.language:28} {corpus.repo_id}@{corpus.revision[:8]}")
        return 0

    if args.rescore:
        for path in sorted(raw_dir().glob("*.json")):
            with path.open(encoding="utf-8") as handle:
                write_result(path.name, json.load(handle))
    elif not args.report_only:
        for corpus in corpora.CORPORA:
            if languages and corpus.language not in languages:
                continue
            path = corpora.manifest_path(corpus.key, corpus.language)
            cached = path.exists() and all(
                (corpora.cache_dir() / "audio" / f"{r['source']}_{r['language']}" / str(r["audio_file"])).exists()
                for r in corpora.read_manifest(path)
            )
            cached = cached and corpora.references_path(corpus.key, corpus.language).exists()
            if args.force_fetch or not cached:
                print(f"[fetch] {corpus.repo_id} {corpus.language}", flush=True)
                before = path.read_bytes() if path.exists() else None
                corpora.fetch(corpus)
                if before is not None and before != path.read_bytes():
                    print(f"[fetch] WARNING: {path.name} changed; the sample differs", flush=True)
        if args.fetch_only:
            return 0

        sources = load_sources(languages, args.testset)
        wanted = split_arg(args.sources)
        if wanted:
            sources = {key: rows for key, rows in sources.items() if key[0] in wanted}
        for (source, language), rows in sources.items():
            if source != "testset":
                bad = [r["clip_id"] for r in rows if not corpora.verify_audio(r)]
                if bad:
                    print(f"audio hash mismatch in {source} {language}: {bad[:3]}", file=sys.stderr)
                    return 1
        for key in model_keys:
            jobs = [
                (source, language, variant)
                for (source, language) in sources
                if language in specs[key].languages
                for variant in variants
                if not (source == "testset" and variant == "opus24")
                and (args.force or not result_path(key, source, language, variant).exists())
            ]
            if jobs:
                score_model(key, jobs, sources, args)

    if args.limit:
        print(f"smoke run: results in {RESULTS_DIR}, RESULTS.md untouched")
        return 0
    if args.window_seconds:
        print(f"results in {RESULTS_DIR}, RESULTS.md untouched")
        return 0
    text = report.build(RESULTS_DIR)
    with (HERE / "RESULTS.md").open("w", encoding="utf-8", newline="\n") as handle:
        handle.write(text)
    print(f"wrote {HERE / 'RESULTS.md'}")
    worst = report.build_worst(RESULTS_DIR, raw_dir())
    if worst:
        target = HERE / "local" / "WORST_TRANSCRIPTS.md"
        target.parent.mkdir(exist_ok=True)
        with target.open("w", encoding="utf-8", newline="\n") as handle:
            handle.write(worst)
        print(f"wrote {target} (not in git)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
