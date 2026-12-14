"""Translation comparison: open models, Hausa, Yoruba and Igbo into English.

    eval/.venv/Scripts/python eval/translation/run.py            # run and report
    eval/.venv/Scripts/python eval/translation/run.py --report-only

Test sentences: the 100 FLEURS clips per language that the speech bake-off
scored (`eval/bakeoff/manifests`). FLEURS reads the same sentences in each
language, so the English reference is the `en_us` row with the same id.

Two inputs per model:
- `clean`: the corpus sentence, as a person would type it;
- `asr`: the transcript the chosen speech model produced for that clip, which
  is what the pipeline hands to the translator for a voice report.

No sentence enters git. `results/*.json` holds scores and timings. Sources,
references and model output stay in the bake-off cache folder.

Needs the bake-off cache (run `eval/bakeoff/run.py` first).
"""

from __future__ import annotations

import argparse
import csv
import json
import sys
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
sys.path.insert(0, str(ROOT / "services" / "ai"))
sys.path.insert(0, str(ROOT / "eval" / "bakeoff"))

import corpora
from plainsight_ai.translate.hf import BY_KEY, HfTranslator

RESULTS = HERE / "results"
FLEURS = "google/fleurs"
FLEURS_REVISION = "70bb2e84b976b7e960aa89f1c648e09c59f894dd"
LANGUAGES = ("ha", "yo", "ig")
# The transcripts of the speech model chosen for these languages.
ASR_KEY = "omniasr-ctc-1b"
DEFAULT_MODELS = ("opus-mt-ha-en", "opus-mt-yo-en", "opus-mt-ig-en", "m2m100-418m")
BOOTSTRAP = 1000
SEED = 20261201


def english_by_id() -> dict[str, str]:
    """FLEURS id to English sentence, from the en_us text files of each split."""
    from huggingface_hub import hf_hub_download

    out: dict[str, str] = {}
    for split in ("train", "dev", "test"):
        path = hf_hub_download(
            FLEURS, f"data/en_us/{split}.tsv", repo_type="dataset", revision=FLEURS_REVISION
        )
        with open(path, encoding="utf-8", newline="") as handle:
            for row in csv.reader(handle, delimiter="\t", quoting=csv.QUOTE_NONE):
                if len(row) >= 3:
                    out.setdefault(row[0], row[2])
    return out


def load_pairs(language: str, english: dict[str, str]) -> list[dict[str, str]]:
    manifest = corpora.read_manifest(corpora.manifest_path("fleurs", language))
    sources = corpora.read_references("fleurs", language)
    raw_path = corpora.cache_dir() / "raw" / f"{ASR_KEY}__fleurs__{language}__clean.json"
    heard = {
        clip["clip_id"]: clip["hypothesis"]
        for clip in json.loads(raw_path.read_text(encoding="utf-8"))["clips"]
    }
    pairs = []
    for row in manifest:
        clip_id = str(row["clip_id"])
        reference = english.get(str(row["corpus_id"]))
        if reference and clip_id in sources and clip_id in heard:
            pairs.append(
                {"clip_id": clip_id, "clean": sources[clip_id], "asr": heard[clip_id], "en": reference}
            )
    return pairs


def score(hypotheses: list[str], references: list[str]) -> dict[str, object]:
    from sacrebleu.metrics import BLEU, CHRF

    chrf = CHRF(word_order=2)  # chrF++
    bleu = BLEU()
    c = chrf.corpus_score(hypotheses, [references])
    b = bleu.corpus_score(hypotheses, [references])
    # Bootstrap over sentences for a 95% interval on chrF++.
    import random

    rng = random.Random(SEED)
    n = len(hypotheses)
    samples = []
    for _ in range(BOOTSTRAP):
        picks = [rng.randrange(n) for _ in range(n)]
        samples.append(
            chrf.corpus_score([hypotheses[i] for i in picks], [[references[i] for i in picks]]).score
        )
    samples.sort()
    return {
        "chrf_pp": round(c.score, 2),
        "chrf_pp_low": round(samples[int(0.025 * BOOTSTRAP)], 2),
        "chrf_pp_high": round(samples[int(0.975 * BOOTSTRAP) - 1], 2),
        "bleu": round(b.score, 2),
        "empty_outputs": sum(1 for h in hypotheses if not h.strip()),
    }


def run_model(
    key: str, device: str, pairs: dict[str, list[dict[str, str]]], quant: str = "none", limit: int = 0
) -> None:
    import torch

    spec = BY_KEY[key]
    languages = [lang for lang in LANGUAGES if lang in spec.languages]
    translator = HfTranslator(
        {lang: key for lang in languages}, device=device, half=device == "cuda", quant=quant
    )
    if limit:
        pairs = {language: items[:limit] for language, items in pairs.items()}
    variant_name = device if quant == "none" else f"{device}-{quant}"
    if device == "cuda":
        torch.cuda.reset_peak_memory_stats()
    started = time.perf_counter()
    translator.load()
    load_seconds = time.perf_counter() - started

    for language in languages:
        result: dict[str, object] = {
            "schema_version": 1,
            "model_key": key,
            "model_id": spec.repo_id,
            "model_version": spec.revision,
            "licence": spec.licence,
            "language": language,
            "device": variant_name,
            "sentences": len(pairs[language]),
            "load_seconds": round(load_seconds, 2),
            "inputs": {},
        }
        outputs: dict[str, dict[str, str]] = {}
        for variant in ("clean", "asr"):
            hypotheses = []
            started = time.perf_counter()
            for pair in pairs[language]:
                done = translator.translate(pair[variant], language)
                hypotheses.append(done.text if done else "")
            seconds = time.perf_counter() - started
            scores = score(hypotheses, [pair["en"] for pair in pairs[language]])
            scores["seconds_per_sentence"] = round(seconds / max(len(hypotheses), 1), 3)
            result["inputs"][variant] = scores  # type: ignore[index]
            outputs[variant] = {
                pair["clip_id"]: text for pair, text in zip(pairs[language], hypotheses, strict=True)
            }
        if device == "cuda":
            result["peak_vram_mb"] = round(torch.cuda.max_memory_allocated() / 1e6)
        RESULTS.mkdir(exist_ok=True)
        name = f"{key}__{language}__{variant_name}.json"
        (RESULTS / name).write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8", newline="\n")
        # Model output holds corpus-derived text: cache folder only.
        raw = corpora.cache_dir() / "translation-raw"
        raw.mkdir(parents=True, exist_ok=True)
        (raw / name).write_text(json.dumps(outputs, ensure_ascii=False, indent=1), encoding="utf-8")
        print(f"{key} {language} {variant_name}: {result['inputs']}")
    translator.unload()


def report() -> None:
    rows = [json.loads(p.read_text(encoding="utf-8")) for p in sorted(RESULTS.glob("*.json"))]
    lines = [
        "# Translation comparison: results",
        "",
        "Built by `eval/translation/run.py` from `results/*.json`. Do not edit by hand.",
        "",
        ("Score: chrF++ (0 to 100, higher is better) with a 95% bootstrap interval, and BLEU. "
        "100 FLEURS test sentences per language, the same clips the speech bake-off scored. "
        "`clean` feeds the corpus sentence; `asr` feeds the chosen speech model's transcript."),
        "",
        "| Language | Model | Device | Input | chrF++ (95% interval) | BLEU | Empty | s per sentence | Peak VRAM (MB) | Licence |",
        "| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |",
    ]
    for language in LANGUAGES:
        for row in rows:
            if row["language"] != language:
                continue
            for variant, s in row["inputs"].items():
                lines.append(
                    f"| {language} | `{row['model_key']}` | {row['device']} | {variant} | "
                    f"{s['chrf_pp']:.1f} ({s['chrf_pp_low']:.1f} to {s['chrf_pp_high']:.1f}) | "
                    f"{s['bleu']:.1f} | {s['empty_outputs']} | {s['seconds_per_sentence']:.2f} | "
                    f"{row.get('peak_vram_mb', 'n/a')} | {row['licence']} |"
                )
    notes = HERE / "notes.md"
    if notes.exists():
        lines += ["", notes.read_text(encoding="utf-8").strip()]
    (HERE / "RESULTS.md").write_text("\n".join(lines) + "\n", encoding="utf-8", newline="\n")
    print(f"wrote {HERE / 'RESULTS.md'}")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--models", nargs="+", default=list(DEFAULT_MODELS), choices=sorted(BY_KEY))
    parser.add_argument("--device", default="cpu", choices=("cpu", "cuda"))
    parser.add_argument("--quant", default="none", choices=("none", "8bit", "4bit"))
    parser.add_argument("--limit", type=int, default=0, help="score the first N sentences only")
    parser.add_argument("--report-only", action="store_true")
    args = parser.parse_args()
    if not args.report_only:
        english = english_by_id()
        pairs = {language: load_pairs(language, english) for language in LANGUAGES}
        print({language: len(items) for language, items in pairs.items()})
        for key in args.models:
            run_model(key, args.device, pairs, args.quant, args.limit)
    report()


if __name__ == "__main__":
    main()
