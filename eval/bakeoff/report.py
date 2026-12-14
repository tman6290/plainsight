"""Build RESULTS.md from results/*.json. No number in the report is typed by hand.

The output depends only on the results files and `notes.md`, so a second run
gives the same bytes (acceptance check 2).
"""

from __future__ import annotations

import json
from pathlib import Path

from metrics import Score, bootstrap, clip_counts, rate
from normalise import normalise, normalise_toneless

HERE = Path(__file__).resolve().parent
LANGUAGE_NAMES = {"ha": "Hausa", "yo": "Yorùbá", "ig": "Igbo", "pcm": "Nigerian Pidgin", "en": "English"}
LANGUAGE_ORDER = ("ha", "yo", "ig", "pcm", "en")
VARIANT_NAMES = {
    "clean": "clean clips as published",
    "opus24": "the same clips as WebM/Opus at 24 kbit/s",
}
WORST = 20


def load_results(results_dir: Path) -> list[dict]:
    results = []
    for path in sorted(results_dir.glob("*.json")):
        with path.open(encoding="utf-8") as handle:
            data = json.load(handle)
        if data.get("limit"):
            continue  # a smoke run, not evidence
        results.append(data)
    return results


def count_clips(clips: list[dict], language: str) -> list[dict]:
    """Turn transcripts into per-clip edit counts. The text itself is dropped.

    results/*.json holds these counts. Reference sentences and model output stay
    in the cache, because some corpus sentences name real people and parties.
    """
    counted = []
    for clip in clips:
        counts = clip_counts(normalise(clip["reference"]), normalise(clip["hypothesis"]))
        row = {
            "clip_id": clip["clip_id"],
            "audio_seconds": clip["audio_seconds"],
            "seconds": clip["seconds"],
            "char_edits": counts.char_edits,
            "char_ref": counts.char_ref,
            "word_edits": counts.word_edits,
            "word_ref": counts.word_ref,
        }
        if language == "yo":
            flat = clip_counts(
                normalise_toneless(clip["reference"]), normalise_toneless(clip["hypothesis"])
            )
            row |= {
                "toneless_char_edits": flat.char_edits,
                "toneless_char_ref": flat.char_ref,
                "toneless_word_edits": flat.word_edits,
                "toneless_word_ref": flat.word_ref,
            }
        counted.append(row)
    return counted


def score(result: dict, *, toneless: bool = False) -> dict:
    prefix = "toneless_" if toneless else ""
    clips = result["clips"]
    audio = sum(c["audio_seconds"] for c in clips)
    spent = sum(c["seconds"] for c in clips)
    return {
        "n": len(clips),
        "cer": bootstrap([(c[prefix + "char_edits"], c[prefix + "char_ref"]) for c in clips]),
        "wer": bootstrap([(c[prefix + "word_edits"], c[prefix + "word_ref"]) for c in clips]),
        "rtf": spent / audio if audio else 0.0,
        "audio_seconds": audio,
    }


def pct(value: Score) -> str:
    return f"{value.value * 100:.1f} [{value.low * 100:.1f}, {value.high * 100:.1f}]"


def cell(text: object) -> str:
    return str(text).replace("|", "\\|").replace("\n", " ")


def eligible(result: dict, scored: dict) -> tuple[bool, str]:
    reasons = []
    if result.get("licence_status", "clear") != "clear":
        reasons.append("licence " + result["licence_status"])
    if result["device"] != "cuda":
        reasons.append("ran on CPU")
    if scored["rtf"] >= 1.0:
        reasons.append("slower than real time")
    return (not reasons, "; ".join(reasons))


def table(results: list[dict], language: str) -> list[str]:
    toneless = language == "yo"
    head = "| Model | n | CER % [95% CI] | WER % [95% CI] |"
    rule = "| --- | ---: | --- | --- |"
    if toneless:
        head += " CER %, no tone marks | WER %, no tone marks |"
        rule += " --- | --- |"
    head += " RTF | Peak VRAM, MB | Load, s | Decoded as | Eligible |"
    rule += " ---: | ---: | ---: | --- | --- |"
    lines = [head, rule]
    scored_rows = sorted(((score(r), r) for r in results), key=lambda item: item[0]["cer"].value)
    for scored, result in scored_rows:
        row = f"| `{result['model_key']}` | {scored['n']} | {pct(scored['cer'])} | {pct(scored['wer'])} |"
        if toneless:
            flat = score(result, toneless=True)
            row += f" {pct(flat['cer'])} | {pct(flat['wer'])} |"
        ok, why = eligible(result, scored)
        vram = result["peak_vram_mb"] if result["peak_vram_mb"] is not None else "n/a"
        decoded = result["decode_language"] or "model decides"
        row += (
            f" {scored['rtf']:.3f} | {vram} | {result['load_seconds']:.1f} |"
            f" {cell(decoded)} | {'yes' if ok else 'no: ' + why} |"
        )
        lines.append(row)
    return lines


def winner(results: list[dict]) -> tuple[dict, dict] | None:
    best = None
    for result in results:
        scored = score(result)
        if not eligible(result, scored)[0]:
            continue
        if best is None or scored["cer"].value < best[0]["cer"].value:
            best = (scored, result)
    return best


def pick_winners(results: list[dict]) -> list[tuple[str, str, dict]]:
    """(language, source, result) of the proposed model for each clean source."""
    groups: dict[tuple[str, str], list[dict]] = {}
    for result in results:
        if result["variant"] == "clean":
            groups.setdefault((result["language"], result["source"]), []).append(result)
    picked = []
    for language in LANGUAGE_ORDER:
        for key in sorted(k for k in groups if k[0] == language):
            best = winner(groups[key])
            if best is not None:
                picked.append((language, key[1], best[1]))
    return picked


def build_worst(results_dir: Path, raw_dir: Path) -> str:
    """The twenty worst transcripts per language, from the cached transcripts.

    This text quotes corpus sentences, so run.py writes it to a folder git ignores.
    """
    out = [
        "# Twenty worst transcripts per language",
        "",
        "Not for publication. The reference sentences come from public corpora (CC BY 4.0). Some",
        "name real people and parties, so this file stays out of git. Share it privately with the",
        "native-speaker reviewers.",
        "",
        "From the proposed model on the clean clips, worst CER first, both sides normalised.",
        "",
    ]
    found = False
    for language, source, result in pick_winners(load_results(results_dir)):
        name = f"{result['model_key']}__{source}__{language}__clean.json"
        if not (raw_dir / name).exists():
            continue
        with (raw_dir / name).open(encoding="utf-8") as handle:
            raw = json.load(handle)
        found = True
        out += [f"## {LANGUAGE_NAMES[language]}: `{result['model_key']}` on `{source}`", ""]
        out += worst_clips(raw)
        out += [""]
    return "\n".join(out) if found else ""


def worst_clips(result: dict) -> list[str]:
    rows = []
    for clip in result["clips"]:
        ref, hyp = normalise(clip["reference"]), normalise(clip["hypothesis"])
        counts = clip_counts(ref, hyp)
        rows.append((rate(counts.char_edits, counts.char_ref), clip["clip_id"], ref, hyp))
    rows.sort(key=lambda item: (-item[0], item[1]))
    lines = ["| Clip | CER % | Reference | Model output |", "| --- | ---: | --- | --- |"]
    for cer, clip_id, ref, hyp in rows[:WORST]:
        lines.append(f"| `{clip_id}` | {cer * 100:.0f} | {cell(ref)} | {cell(hyp) or '(empty)'} |")
    return lines


# The proposed bar of notes.md, section 6. Tofa and Bunmi set the final values.
BAR_CER = 0.15
BAR_CER_UPPER = 0.20
BAR_OPUS_COST = 0.03


def bar_table(winners: list[tuple[str, str, dict]], groups: dict) -> list[str]:
    lines = [
        (
            "| Language | Model | 1. CER at or below 15% | 2. Upper bound at or below 20% |"
            " 3. Opus cost at or below 3 points | Tests 1 to 3 |"
        ),
        "| --- | --- | --- | --- | --- | --- |",
    ]
    for language, source, result in winners:
        toneless = language == "yo"
        clean = score(result, toneless=toneless)["cer"]
        opus_result = next(
            (
                r
                for r in groups.get((language, source, "opus24"), [])
                if r["model_key"] == result["model_key"]
            ),
            None,
        )
        tests = [clean.value <= BAR_CER, clean.high <= BAR_CER_UPPER]
        cells = [
            f"{clean.value * 100:.1f}: {'pass' if tests[0] else 'fail'}",
            f"{clean.high * 100:.1f}: {'pass' if tests[1] else 'fail'}",
        ]
        if opus_result is None:
            tests.append(False)
            cells.append("not run")
        else:
            cost = score(opus_result, toneless=toneless)["cer"].value - clean.value
            tests.append(cost <= BAR_OPUS_COST)
            cells.append(f"{cost * 100:+.1f}: {'pass' if tests[2] else 'fail'}")
        name = LANGUAGE_NAMES[language] + (", no tone marks" if toneless else "")
        lines.append(
            f"| {name} | `{result['model_key']}` | {' | '.join(cells)} |"
            f" {'provisional pass' if all(tests) else 'fail'} |"
        )
    return [*lines, ""]


def build(results_dir: Path) -> str:
    results = load_results(results_dir)
    out: list[str] = [
        "# Speech bake-off results",
        "",
        "Built by `eval/bakeoff/report.py` from `eval/bakeoff/results/*.json`. Do not edit by hand:",
        "run `python eval/bakeoff/run.py --report-only`. The prose in sections 5 and 6 comes from",
        "`eval/bakeoff/notes.md`.",
        "",
    ]
    if not results:
        out += ["No results yet.", ""]
        return "\n".join(out)

    def uniq(key: str) -> str:
        return ", ".join(sorted({str(r[key]) for r in results if r.get(key) is not None}))

    versions = sorted({json.dumps(r["versions"], sort_keys=True) for r in results})
    out += [
        "## 1. Setup",
        "",
        f"- GPU: {uniq('gpu') or 'none'}. Device: {uniq('device')}. Precision: {uniq('precision')}.",
        f"- Decoding: {uniq('decoding')}. No language model, no beam search.",
        f"- Library versions: {'; '.join(versions)}.",
        f"- Sampling seed: {uniq('seed')}. Bootstrap: 1,000 resamples, 95% percentile interval.",
        "- CER and WER are corpus-level: total edits over total reference length, after the",
        "  normalisation in `normalise.py` (NFC, lower case, punctuation stripped).",
        "- RTF is model time over audio time, one clip at a time. Below 1 is faster than real time.",
        "  Decoding with ffmpeg sits outside the timing.",
        "- Peak VRAM is PyTorch's peak allocation for the model across all of its runs, weights",
        "  included. The CUDA context adds a few hundred MB on top.",
        "- Eligible means: licence cleared in `CANDIDATES.md`, ran on the GPU, faster than real time.",
        "",
        "## 2. Tables",
        "",
    ]

    groups: dict[tuple[str, str, str], list[dict]] = {}
    for result in results:
        groups.setdefault((result["language"], result["source"], result["variant"]), []).append(result)

    for language in LANGUAGE_ORDER:
        keys = sorted(k for k in groups if k[0] == language)
        if not keys:
            continue
        out += [f"### {LANGUAGE_NAMES[language]} (`{language}`)", ""]
        for key in keys:
            _, source, variant = key
            out += [f"**Source `{source}`, {VARIANT_NAMES.get(variant, variant)}**", ""]
            out += table(groups[key], language)
            out += [""]

    out += [
        "## 3. Proposed winner per language",
        "",
        "Rule: lowest CER on the clean public clips among eligible models. The Opus column shows what",
        "the same model scores on the codec the observer app sends.",
        "",
        "| Language | Source | Proposed model | CER % [95% CI] | WER % [95% CI] | CER % on Opus copy | RTF | Peak VRAM, MB |",
        "| --- | --- | --- | --- | --- | --- | ---: | ---: |",
    ]
    winners: list[tuple[str, str, dict]] = []
    for language in LANGUAGE_ORDER:
        clean = sorted(k for k in groups if k[0] == language and k[2] == "clean")
        if not clean:
            out.append(f"| {LANGUAGE_NAMES[language]} | none | not measured | | | | | |")
            continue
        for key in clean:
            best = winner(groups[key])
            if best is None:
                out.append(f"| {LANGUAGE_NAMES[language]} | `{key[1]}` | no eligible model | | | | | |")
                continue
            scored, result = best
            opus = next(
                (
                    pct(score(r)["cer"])
                    for r in groups.get((language, key[1], "opus24"), [])
                    if r["model_key"] == result["model_key"]
                ),
                "not run",
            )
            out.append(
                f"| {LANGUAGE_NAMES[language]} | `{key[1]}` | `{result['model_key']}` |"
                f" {pct(scored['cer'])} | {pct(scored['wer'])} | {opus} |"
                f" {scored['rtf']:.3f} | {result['peak_vram_mb']} |"
            )
            winners.append((language, key[1], result))
    out += [""]

    out += [
        "## 4. Twenty worst transcripts per language",
        "",
        "Not printed here. The run writes them to `eval/bakeoff/local/WORST_TRANSCRIPTS.md`, which git",
        "ignores, for Bunmi and the native-speaker reviewers. Reason: the reference sentences of the",
        "Pidgin corpus are read news. They name real politicians and parties and repeat allegations",
        "about named people. The project keeps such text out of its repo (`docs/RED_LINES.md`), so",
        "the results files hold edit counts per clip and no sentence. The transcripts sit in the",
        "cache folder beside the audio, and the one command rebuilds them.",
        "",
    ]

    notes = HERE / "notes.md"
    if notes.exists():
        out += [notes.read_text(encoding="utf-8").rstrip("\n"), ""]
        out += bar_table(winners, groups)

    out += ["## 7. Models and weight files", "", "| Model | Hub id | Revision | Licence | Weight file | SHA-256 |", "| --- | --- | --- | --- | --- | --- |"]
    seen: set[tuple[str, str]] = set()
    for result in sorted(results, key=lambda r: r["model_key"]):
        for weight in result["weights"]:
            mark = (result["model_key"], weight["file"] + weight["repo_id"])
            if mark in seen:
                continue
            seen.add(mark)
            out.append(
                f"| `{result['model_key']}` | `{weight['repo_id']}` | `{weight['revision'][:12]}` |"
                f" {result['model_licence']} | `{weight['file']}` | `{weight['sha256']}` |"
            )
    out += [""]
    return "\n".join(out)


if __name__ == "__main__":
    print(build(HERE / "results"))
