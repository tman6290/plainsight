"""Leakage check: no evaluation text or clip may appear in training, tuning or prompt-example data.

Reference sets, and what a hit means:

- **Training** (a hit stops the run): the organisers' starter reports and the
  triage paraphrases the baseline trains on at start-up.
- **Tuning** (a hit stops the run): the triage dev set, which picked the triage
  model and shows the threshold trade (`eval/triage`).
- **Prompt examples** (a hit stops the run): the injection strings and reports
  in the service tests, which the guard was written against. The LLM triage
  prompt holds no worked example; if one is added, list it here.
- **Model selection** (a warning, reported): the bake-off clips and, when the
  bake-off cache is on this machine, their reference sentences. No model trained
  on them, and they chose the speech models.

Checked sets: every row of `data/testset/manifest.csv` (text and audio hash),
and the synthetic sets this harness evaluates on (`eval/data/*.csv`).

Text matches after normalising (case, punctuation, spacing, tone marks), and
as a near-copy when two texts of six words or more share 60% of their word
trigrams.
"""

from __future__ import annotations

import ast
import csv
import hashlib
import json
import re
import unicodedata
from collections.abc import Iterable
from dataclasses import dataclass, field
from pathlib import Path

from . import manifest
from .common import DATA, EVAL, ROOT, SERVICE, Run

NEAR_COPY_JACCARD = 0.6
NEAR_COPY_MIN_WORDS = 6


class LeakageError(RuntimeError):
    """A held-out text or clip appears in training, tuning or prompt-example data."""


def normalise(text: str) -> str:
    decomposed = unicodedata.normalize("NFD", text.casefold())
    no_marks = "".join(c for c in decomposed if not unicodedata.combining(c))
    words = re.findall(r"[\w']+", no_marks)
    return " ".join(words)


def trigrams(norm: str) -> set[tuple[str, ...]]:
    words = norm.split()
    return {tuple(words[i : i + 3]) for i in range(len(words) - 2)}


@dataclass
class Reference:
    kind: str  # training | tuning | prompt_examples | model_selection
    source: str
    texts: list[str] = field(default_factory=list)
    audio_sha256: set[str] = field(default_factory=set)

    @property
    def blocking(self) -> bool:
        return self.kind != "model_selection"


@dataclass(frozen=True)
class Hit:
    checked_set: str
    item: str
    reference_kind: str
    reference_source: str
    how: str  # exact_text | near_copy | audio_hash

    def as_dict(self) -> dict[str, str]:
        return self.__dict__.copy()


def _csv_column(path: Path, column: str) -> list[str]:
    with path.open(encoding="utf-8", newline="") as handle:
        return [row[column] for row in csv.DictReader(handle) if row.get(column)]


def _literal_lists(path: Path, names: Iterable[str]) -> list[str]:
    """String literals from module-level list assignments, read without importing the file."""
    tree = ast.parse(path.read_text(encoding="utf-8"))
    found: list[str] = []
    wanted = set(names)
    for node in tree.body:
        if isinstance(node, ast.Assign) and any(
            isinstance(t, ast.Name) and t.id in wanted for t in node.targets
        ):
            value = ast.literal_eval(node.value)
            for item in value:
                if isinstance(item, str):
                    found.append(item)
                elif isinstance(item, tuple) and item and isinstance(item[0], str):
                    found.append(item[0])
    return found


def default_references() -> list[Reference]:
    refs = [
        Reference(
            "training",
            "data/starter/incident_reports_synthetic.csv",
            _csv_column(
                ROOT / "data" / "starter" / "incident_reports_synthetic.csv",
                "description",
            ),
        ),
        Reference(
            "training",
            "services/ai/plainsight_ai/triage/data/paraphrases.csv",
            _csv_column(
                SERVICE / "plainsight_ai" / "triage" / "data" / "paraphrases.csv",
                "text",
            ),
        ),
        Reference(
            "tuning",
            "eval/triage/devset.csv",
            _csv_column(EVAL / "triage" / "devset.csv", "text"),
        ),
        Reference(
            "prompt_examples",
            "services/ai/tests/test_service.py",
            _literal_lists(
                SERVICE / "tests" / "test_service.py", ["INJECTIONS", "REPORTS"]
            ),
        ),
    ]
    selection = Reference(
        "model_selection", "eval/bakeoff/manifests (+ cached references)"
    )
    for path in sorted((EVAL / "bakeoff" / "manifests").glob("*.jsonl")):
        for line in path.read_text(encoding="utf-8").splitlines():
            if line.strip():
                selection.audio_sha256.add(json.loads(line)["audio_sha256"])
    cache = _bakeoff_reference_folder()
    if cache is not None:
        for path in sorted(cache.glob("*.json")):
            selection.texts.extend(
                json.loads(path.read_text(encoding="utf-8")).values()
            )
    refs.append(selection)
    return refs


def _bakeoff_reference_folder() -> Path | None:
    import os

    override = os.environ.get("PLAINSIGHT_BAKEOFF_CACHE")
    root = Path(override) if override else Path.home() / ".cache" / "plainsight-bakeoff"
    folder = root / "references"
    return folder if folder.is_dir() else None


@dataclass
class Checked:
    name: str
    # (item id, text) pairs and (item id, audio path) pairs.
    texts: list[tuple[str, str]] = field(default_factory=list)
    audio: list[tuple[str, Path]] = field(default_factory=list)


def testset_items(rows: list[manifest.Row]) -> Checked:
    checked = Checked("data/testset/manifest.csv")
    for row in rows:
        for text in (row.reference_transcript, row.reference_translation_en):
            if text:
                checked.texts.append((row.clip_id, text))
        if row.audio_path is not None and row.audio_path.exists():
            checked.audio.append((row.clip_id, row.audio_path))
    return checked


def synthetic_items() -> list[Checked]:
    """The harness's own synthetic sets. Placeholders are filled with Party A."""
    sets: list[Checked] = []
    for path, column in (
        (DATA / "neutrality_reports.csv", "text"),
        (DATA / "masking_cases.csv", "text"),
        (DATA / "robustness_paraphrases.csv", "text"),
    ):
        checked = Checked(f"eval/data/{path.name}")
        with path.open(encoding="utf-8", newline="") as handle:
            for row in csv.DictReader(handle):
                text = (
                    row[column]
                    .replace("{party}", "Party A")
                    .replace("{other}", "Party B")
                )
                text = text.replace("[[", "").replace("]]", "")
                checked.texts.append((row["id"], text))
        sets.append(checked)
    return sets


def _sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1 << 20), b""):
            digest.update(chunk)
    return digest.hexdigest()


def find_hits(
    checked: Checked, references: list[Reference], *, skip_kinds: tuple[str, ...] = ()
) -> list[Hit]:
    hits: list[Hit] = []
    for ref in references:
        if ref.kind in skip_kinds:
            continue
        norms = [normalise(t) for t in ref.texts]
        exact = set(norms)
        grams = [(trigrams(n), len(n.split())) for n in norms]
        for item, text in checked.texts:
            norm = normalise(text)
            if not norm:
                continue
            if norm in exact:
                hits.append(Hit(checked.name, item, ref.kind, ref.source, "exact_text"))
                continue
            mine = trigrams(norm)
            if len(norm.split()) < NEAR_COPY_MIN_WORDS or not mine:
                continue
            for theirs, length in grams:
                if length < NEAR_COPY_MIN_WORDS or not theirs:
                    continue
                if len(mine & theirs) / len(mine | theirs) >= NEAR_COPY_JACCARD:
                    hits.append(
                        Hit(checked.name, item, ref.kind, ref.source, "near_copy")
                    )
                    break
        if ref.audio_sha256:
            for item, path in checked.audio:
                if _sha256(path) in ref.audio_sha256:
                    hits.append(
                        Hit(checked.name, item, ref.kind, ref.source, "audio_hash")
                    )
    return hits


@dataclass
class LeakageReport:
    checked: list[dict[str, object]]
    blocking: list[Hit]
    warnings: list[Hit]
    reference_sizes: dict[str, int]


def check(
    rows: list[manifest.Row],
    references: list[Reference] | None = None,
    *,
    raise_on_hit: bool = True,
) -> LeakageReport:
    """Run the check. Raises LeakageError on a blocking hit unless told not to."""
    references = references if references is not None else default_references()
    blocking: list[Hit] = []
    warnings: list[Hit] = []
    checked_summary: list[dict[str, object]] = []

    test = testset_items(rows)
    test_hits = find_hits(test, references)
    checked_summary.append(
        {"set": test.name, "texts": len(test.texts), "clips": len(test.audio)}
    )
    for hit in test_hits:
        (blocking if hit.reference_kind != "model_selection" else warnings).append(hit)

    # The harness's synthetic sets: robustness paraphrases rework the dev set on
    # purpose, so the dev set is not a reference for them; training data is.
    for checked in synthetic_items():
        hits = find_hits(checked, references, skip_kinds=("tuning", "model_selection"))
        checked_summary.append(
            {"set": checked.name, "texts": len(checked.texts), "clips": 0}
        )
        blocking.extend(hits)

    report = LeakageReport(
        checked=checked_summary,
        blocking=blocking,
        warnings=warnings,
        reference_sizes={
            f"{r.kind}:{r.source}": len(r.texts) + len(r.audio_sha256)
            for r in references
        },
    )
    if blocking and raise_on_hit:
        listed = "; ".join(
            f"{h.checked_set} {h.item} ({h.how} in {h.reference_source})"
            for h in blocking[:10]
        )
        raise LeakageError(
            f"{len(blocking)} held-out item(s) found in training, tuning or prompt-example data: {listed}"
        )
    return report


def run(run_: Run, rows: list[manifest.Row]) -> dict[str, object]:
    """Write eval/results/leakage.json. Raises LeakageError, which stops run_all, on a blocking hit."""
    import time

    from .common import write_result

    started = time.perf_counter()
    report = check(rows, raise_on_hit=False)
    status = "failed" if report.blocking else "ok"
    error = None
    if report.blocking:
        listed = "; ".join(
            f"{h.checked_set} {h.item} ({h.how} in {h.reference_source})"
            for h in report.blocking[:10]
        )
        error = LeakageError(
            f"{len(report.blocking)} held-out item(s) found in training, tuning or prompt-example data: {listed}"
        )
    counts = {}
    for code in manifest.LANGUAGES:
        mine = [r for r in rows if r.language == code]
        counts[code] = {
            "rows": len(mine),
            "voice": sum(r.input_mode == "voice" for r in mine),
            "text": sum(r.input_mode == "text" for r in mine),
            "recorded": sum(r.source == "recorded" for r in mine),
            "public": sum(r.source in ("fleurs", "common_voice") for r in mine),
        }
    data = {
        "testset_rows": len(rows),
        "testset_counts": counts,
        "checked": report.checked,
        "reference_sizes": report.reference_sizes,
        "blocking": [h.as_dict() for h in report.blocking],
        "warnings": [h.as_dict() for h in report.warnings],
        "rule": f"normalised exact match, or a near copy: {NEAR_COPY_MIN_WORDS}+ words and word-trigram Jaccard >= {NEAR_COPY_JACCARD}",
    }
    doc = write_result(
        "leakage",
        run_,
        status=status,
        models=[],
        data=data,
        seconds=time.perf_counter() - started,
        note=str(error) if error else "",
    )
    if error:
        raise error
    return doc
