"""Run every evaluation suite and render docs/EVALUATION_REPORT.md.

    eval/.venv/Scripts/python eval/run_all.py              # offline suites, rebuilds the front ends
    eval/.venv/Scripts/python eval/run_all.py --live       # also latency and the design audit

Offline needs only the Python environment (eval/requirements.txt), Node and
the repo. `--live` also needs the database, the API, the AI service and the
browser tools (eval/README.md, "Live suites"). Without `--live`, the live
suites keep their last results file, and the report shows when it was made.

Order: the leakage check first (a hit stops the run with exit code 2), then
the suites, the failure cases, the report, and acceptance check 7 (exit code
1 when the report holds a hand-typed or stale number). A neutrality failure
prints a STOP notice and exits with code 3 after the report is written:
bring it to Tofa before anyone touches the model or the prompt.

Each suite draws its random numbers from the seed and its own name, so a
second run with the same seed writes the same tables. The run prints how many
tables matched the previous run.
"""

from __future__ import annotations

import argparse
import importlib.util
import json
import sys
import time
from pathlib import Path
from types import ModuleType

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

from harness import (
    bundle,
    common,
    failures,
    leakage,
    manifest,
    masking,
    neutrality,
    report,
    robustness,
    testset_suites,
)
from harness.processor import Processor
from harness.textpipe import TextPipeline


def load_module(name: str, path: Path) -> ModuleType:
    spec = importlib.util.spec_from_file_location(name, path)
    assert spec and spec.loader
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def snapshot(results: Path) -> dict[str, bytes]:
    """The result files as they stand before this run."""
    if not results.is_dir():
        return {}
    return {
        p.name: p.read_bytes()
        for p in results.iterdir()
        if p.is_file() and p.suffix in (".json", ".md")
    }


def keep_history(
    previous: dict[str, bytes], results: Path, changed: list[str]
) -> Path | None:
    """Prompt 07, step 5: when a number moved, keep both result sets.

    The old files go to results/history/<commit of the old run>/, with a
    note of the tables that changed.
    """
    if "leakage.json" not in previous:
        return None
    commit = json.loads(previous["leakage.json"]).get("git_commit", "unknown")
    folder = results / "history" / commit[:12].replace("+", "-")
    folder.mkdir(parents=True, exist_ok=True)
    for name, data in previous.items():
        (folder / name).write_bytes(data)
    (folder / "CHANGED.txt").write_text(
        "Tables that changed in the next run: " + ", ".join(changed) + "\n",
        encoding="utf-8",
        newline="\n",
    )
    return folder


LIVE_SUITES = {
    "performance": "Needs `--live` with the database, the API and the AI service running.",
    "design_audit": "Needs `--live` with the built apps and the browser tools in var/evaltools.",
    "robustness_audio": "Needs `--live` with the AI service running.",
}


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--seed", type=int, default=common.DEFAULT_SEED)
    parser.add_argument(
        "--manifest",
        type=Path,
        default=manifest.MANIFEST,
        help="test-set manifest (default data/testset/manifest.csv)",
    )
    parser.add_argument(
        "--results",
        type=Path,
        default=common.RESULTS,
        help="results folder (default eval/results)",
    )
    parser.add_argument(
        "--report",
        type=Path,
        default=report.REPORT,
        help="report to fill (default docs/EVALUATION_REPORT.md)",
    )
    parser.add_argument(
        "--live",
        action="store_true",
        help="also run the latency and design-audit suites",
    )
    parser.add_argument(
        "--clips",
        type=int,
        default=10,
        help="public clips per language for the latency suite",
    )
    parser.add_argument(
        "--audio-clips",
        type=int,
        default=20,
        help="public clips per language for the audio robustness suite",
    )
    parser.add_argument(
        "--no-build", action="store_true", help="measure the existing front-end builds"
    )
    args = parser.parse_args()

    common.RESULTS = args.results.resolve()
    common.RESULTS.mkdir(parents=True, exist_ok=True)
    run = common.Run.start(args.seed)
    print(f"seed {run.seed}, commit {run.commit}, results in {common.RESULTS}")

    previous = snapshot(common.RESULTS)
    rows = manifest.load(args.manifest)
    print(f"test set: {len(rows)} rows from {args.manifest}")

    try:
        leakage.run(run, rows)
        print("leakage: clean")
    except leakage.LeakageError as error:
        print(f"LEAKAGE: {error}", file=sys.stderr)
        return 2

    text = TextPipeline()
    print(f"triage model {text.triage.model_version}, threshold {text.threshold}")
    neutral = neutrality.run(run, text, rows)
    print(
        f"neutrality: {neutral['data']['synthetic']['summary']['rows'][0]['pairs']} synthetic swap pairs"
    )
    robustness.run(run, text, rows)
    print("robustness_text: done")
    masking.run(run, rows)
    print("masking: done")

    processor = Processor(text)
    print(
        f"AI service at {processor.url}: {'up' if processor.service_up else 'not reachable'}"
    )
    service_models = processor.models or text.models
    processed = testset_suites.process_all(rows, processor)
    testset_suites.speech(run, rows, processed, service_models)
    testset_suites.translation(run, rows, processed, service_models)
    testset_suites.triage(run, rows, text, testset_suites.organisers_baseline())
    testset_suites.end_to_end(run, rows, processed, text, service_models)
    testset_suites.human_in_the_loop(run)
    testset_suites.usability(run)
    print("test-set suites: done")

    bundle.run(run, build=not args.no_build)
    print("bundle: done")

    if args.live:
        from harness import design_audit

        pipeline_run = load_module("pipeline_run", HERE / "pipeline" / "run.py")
        pipeline_run.latency_suite(run, clips=args.clips)
        print("performance: done")
        design_audit.run(run)
        print("design_audit: done")
        from harness import robustness_audio

        robustness_audio.run(run, rows, per_language=args.audio_clips)
        print("robustness_audio: done")
    for name, note in LIVE_SUITES.items():
        if common.read_result(name) is None:
            common.write_result(
                name, run, status="skipped", models=[], data={}, seconds=0.0, note=note
            )

    failures.write()

    hashes_path = common.RESULTS / "tables.sha256.json"
    before = (
        json.loads(hashes_path.read_text(encoding="utf-8"))
        if hashes_path.exists()
        else {}
    )
    blocks = report.write(args.report)
    if args.report.resolve() == report.REPORT.resolve():
        report.write_model_card()
        report.write_readme()
    after = report.block_hashes(blocks)
    hashes_path.write_text(
        json.dumps(after, indent=2, sort_keys=True) + "\n",
        encoding="utf-8",
        newline="\n",
    )
    if before:
        same = [n for n in after if before.get(n) == after[n]]
        print(
            f"reproduced: {len(same)} of {len(after)} untimed tables match the previous run"
        )
        changed = sorted(set(after) - set(same))
        if changed:
            print(f"changed since the previous run: {', '.join(changed)}")
            kept = keep_history(previous, common.RESULTS, changed)
            if kept:
                print(f"previous result set kept in {kept}")

    problems = report.check(args.report)
    if args.report.resolve() == report.REPORT.resolve():
        # The copies in the Model Card and the README must match the files too.
        problems += report.check_copies()
    for problem in problems:
        print(f"REPORT CHECK: {problem}", file=sys.stderr)
    print(
        f"report: {args.report} ({'check passed' if not problems else 'check FAILED'})"
    )
    print(f"total {time.perf_counter() - run.started:.1f} s")

    failed_pairs = (
        neutral["data"]["synthetic"]["summary"]["failures"]
        + neutral["data"]["testset"]["summary"]["failures"]
    )
    if failed_pairs:
        print(
            f"STOP: {failed_pairs} party-swap pair(s) changed the output. Bring this to Tofa "
            "before touching the model or the prompt (prompt 07, Stop and ask).",
            file=sys.stderr,
        )
        return 3
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())
