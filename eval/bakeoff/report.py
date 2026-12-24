"""Build RESULTS.md from results/*.json. No number in the report is typed by hand.

The output depends only on the results files and `notes.md`, so a second run
gives the same bytes (acceptance check 2).
"""

from __future__ import annotations

import json
from pathlib import Path

from metrics import Score, bootstrap, clip_counts, rate
from normalise import normalise, normalise_folded, normalise_toneless

HERE = Path(__file__).resolve().parent
LANGUAGE_NAMES = {"ha": "Hausa", "yo": "Yorùbá", "ig": "Igbo", "pcm": "Nigerian Pidgin", "en": "English"}
LANGUAGE_ORDER = ("ha", "yo", "ig", "pcm", "en")
VARIANT_NAMES = {
    "clean": "clean clips as published",
    "opus24": "the same clips as WebM/Opus at 24 kbit/s",
}
# The second score some languages get: field prefix, column label, text form.
SECOND_FORMS = {
    "yo": ("toneless_", "no tone marks", normalise_toneless),
    "ha": ("folded_", "marks folded", normalise_folded),
}
TEAM_SOURCE = "testset"
# results/<this folder>: the CTC models on the public clips on 30 Nov 2026, with
# 30 s windows. The main results use the cutting of the service (pieces of 15 s
# or less, cut at pauses), which came on 2 Dec.
OLD_WINDOWS = "windows-30s"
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
        reference = normalise(clip["reference"])
        if not reference:
            # Zero edits over zero words would read as a perfect score.
            raise ValueError(f"clip {clip['clip_id']} has no reference text to score against")
        counts = clip_counts(reference, normalise(clip["hypothesis"]))
        row = {
            "clip_id": clip["clip_id"],
            "audio_seconds": clip["audio_seconds"],
            "seconds": clip["seconds"],
            "char_edits": counts.char_edits,
            "char_ref": counts.char_ref,
            "word_edits": counts.word_edits,
            "word_ref": counts.word_ref,
        }
        if language in SECOND_FORMS:
            prefix, _, form = SECOND_FORMS[language]
            flat = clip_counts(form(clip["reference"]), form(clip["hypothesis"]))
            row |= {
                prefix + "char_edits": flat.char_edits,
                prefix + "char_ref": flat.char_ref,
                prefix + "word_edits": flat.word_edits,
                prefix + "word_ref": flat.word_ref,
            }
        counted.append(row)
    return counted


def score(result: dict, *, second: bool = False) -> dict:
    prefix = SECOND_FORMS[result["language"]][0] if second else ""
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
    second = SECOND_FORMS.get(language)
    head = "| Model | n | CER % [95% CI] | WER % [95% CI] |"
    rule = "| --- | ---: | --- | --- |"
    if second:
        head += f" CER %, {second[1]} | WER %, {second[1]} |"
        rule += " --- | --- |"
    head += " RTF | Peak VRAM, MB | Load, s | Decoded as | Eligible |"
    rule += " ---: | ---: | ---: | --- | --- |"
    lines = [head, rule]
    scored_rows = sorted(((score(r), r) for r in results), key=lambda item: item[0]["cer"].value)
    for scored, result in scored_rows:
        row = f"| `{result['model_key']}` | {scored['n']} | {pct(scored['cer'])} | {pct(scored['wer'])} |"
        if second:
            flat = score(result, second=True)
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
        if result["variant"] == "clean" and result["source"] != TEAM_SOURCE:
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
        "name real people and parties, so this file stays out of git. It was made for a review by",
        "native speakers. Not run. The team had no participants and recruits none before submission.",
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
        clean = score(result, second=toneless)["cer"]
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
            cost = score(opus_result, second=toneless)["cer"].value - clean.value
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
            caption = VARIANT_NAMES.get(variant, variant)
            if source == TEAM_SOURCE:
                caption = "the team's own natural-speech clips, references not checked by a native speaker"
            out += [f"**Source `{source}`, {caption}**", ""]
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
        clean = sorted(
            k for k in groups if k[0] == language and k[2] == "clean" and k[1] != TEAM_SOURCE
        )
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
    out += [
        "",
        "This table applies the rule to every model measured. It is not the list of shipped models:",
        "`docs/MODEL_CARD.md` holds that. `omniasr-llm-1b` (Omnilingual ASR LLM 1B v2) was measured on",
        "22 Dec 2026 and is not shipped: it needs a GPU, and the hosted demo has none. The service keeps",
        "`omniasr-ctc-1b` for Hausa, Yorùbá and Igbo, and `omniasr-ctc-300m` on a machine with no GPU.",
        "",
    ]

    out += [
        "## 4. Twenty worst transcripts per language",
        "",
        "Not printed here. The run writes them to `eval/bakeoff/local/WORST_TRANSCRIPTS.md`, which git",
        "ignores, for Bunmi and native-speaker reviewers. The native-speaker review: Not run. The team had",
        "no participants and recruits none before submission. Reason for keeping it out: the sentences of the",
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
    out += ["", *choice_table(groups, load_results(results_dir / OLD_WINDOWS))]
    return "\n".join(out)


def choice_table(
    groups: dict[tuple[str, str, str], list[dict]], old_windows: list[dict]
) -> list[str]:
    """One row per language and model: what Tofa picks a provider from (prompt 12, step 5)."""
    lines = [
        "## 8. Comparison for the choice per language",
        "",
        "Tofa's decision of 24 Dec 2026: no switch. The service keeps the CTC models (section 3 says why).",
        "",
        "Every model on Hausa, Yorùbá and Igbo, lowest CER on the clean public clips first. Second form:",
        "marks folded for Hausa, no tone marks for Yorùbá. Time per clip is model time on FLEURS and on",
        "the team's clips, which run longer. The team's clips are two or three per language: a smoke test.",
        "",
        "The Omnilingual CTC rows cut the audio at pauses into pieces of 15 s or less, as the service does.",
        "A row marked \"30 s windows (30 Nov)\" is the same model on the same public clips before that change.",
        "",
        "| Language | Model | FLEURS clean, CER / WER % | Second form, CER / WER % | FLEURS Opus, CER / WER % | Team clips, CER / WER % (n) | s per clip, FLEURS / team | Peak VRAM, MB | Licence |",
        "| --- | --- | --- | --- | --- | --- | --- | ---: | --- |",
    ]

    def both(result: dict | None, *, second: bool = False) -> str:
        if result is None:
            return "not run"
        got = score(result, second=second)
        return f"{got['cer'].value * 100:.1f} / {got['wer'].value * 100:.1f}"

    def per_clip(result: dict | None) -> str:
        if result is None:
            return "not run"
        return f"{sum(c['seconds'] for c in result['clips']) / len(result['clips']):.2f}"

    for language in ("ha", "yo", "ig"):

        def find(source: str, variant: str, key: str, code: str = language) -> dict | None:
            rows = groups.get((code, source, variant), [])
            return next((r for r in rows if r["model_key"] == key), None)

        recut = {
            (r["model_key"], r["variant"]): r
            for r in old_windows
            if r["language"] == language and r["source"] == "fleurs"
        }
        rows = [(r, False) for r in groups.get((language, "fleurs", "clean"), [])]
        rows += [(r, True) for (_, variant), r in recut.items() if variant == "clean"]
        for result, is_recut in sorted(rows, key=lambda item: score(item[0])["cer"].value):
            key = result["model_key"]
            opus = recut.get((key, "opus24")) if is_recut else find("fleurs", "opus24", key)
            label = f"`{key}`" + (", 30 s windows (30 Nov)" if is_recut else "")
            team = find(TEAM_SOURCE, "clean", key)
            second = both(result, second=True) if language in SECOND_FORMS else "none"
            count = f" ({len(team['clips'])})" if team else ""
            lines.append(
                f"| {LANGUAGE_NAMES[language]} | {label} | {both(result)} | {second} |"
                f" {both(opus)} | {both(team)}{count} |"
                f" {per_clip(result)} / {per_clip(team)} | {result['peak_vram_mb']} |"
                f" {result['model_licence']} |"
            )
    return [*lines, ""]


if __name__ == "__main__":
    print(build(HERE / "results"))
