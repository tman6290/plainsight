"""Read the team's test-set manifest (`data/testset/manifest.csv`).

The columns are fixed by `data/testset/manifest.template.csv` and described in
`data/testset/README.md`. A missing manifest is not an error: the data-dependent
suites then report `waiting_for_data` with n = 0.
"""

from __future__ import annotations

import csv
from dataclasses import dataclass
from pathlib import Path

from .common import ROOT

TESTSET = ROOT / "data" / "testset"
MANIFEST = TESTSET / "manifest.csv"
TEMPLATE = TESTSET / "manifest.template.csv"
LANGUAGES = ("ha", "yo", "ig", "pcm", "en")


def expected_columns() -> list[str]:
    with TEMPLATE.open(encoding="utf-8", newline="") as handle:
        return next(csv.reader(handle))


@dataclass(frozen=True)
class Row:
    clip_id: str
    language: str
    source: str
    speaker_code: str
    consent_public: bool
    audio_file: str
    input_mode: str
    variation: str
    reference_transcript: str
    reference_translation_en: str
    category: str
    severity: int | None
    pu_id: str
    mentions_party: bool
    mentions_person: bool
    notes: str

    @property
    def audio_path(self) -> Path | None:
        return TESTSET / self.audio_file if self.audio_file else None

    @property
    def triage_input(self) -> str:
        """What the triage stage reads with perfect upstream stages.

        English and Pidgin pass through untranslated in the shipped pipeline, so
        the reference transcript; the other languages, the reference translation.
        """
        if self.language in ("en", "pcm"):
            return self.reference_transcript
        return self.reference_translation_en

    @property
    def publishable_text(self) -> bool:
        """Whether a failure listing may quote this row's words."""
        return self.input_mode == "text" or self.consent_public


class ManifestError(ValueError):
    pass


def load(path: Path | None = None) -> list[Row]:
    """Rows of the manifest, or [] when there is none. Example rows (`*-000`) are skipped."""
    path = path or MANIFEST
    if not path.exists():
        return []
    want = expected_columns()
    rows: list[Row] = []
    with path.open(encoding="utf-8", newline="") as handle:
        reader = csv.DictReader(handle)
        if reader.fieldnames != want:
            raise ManifestError(
                f"{path.name}: the columns differ from manifest.template.csv"
            )
        for line, raw in enumerate(reader, start=2):
            if raw["clip_id"].endswith("-000"):
                continue
            if raw["language"] not in LANGUAGES:
                raise ManifestError(f"{path.name} line {line}: unknown language code")
            severity = raw["severity_0_4"].strip()
            rows.append(
                Row(
                    clip_id=raw["clip_id"],
                    language=raw["language"],
                    source=raw["source"],
                    speaker_code=raw["speaker_code"],
                    consent_public=raw["consent_public"].strip().lower() == "yes",
                    audio_file=raw["audio_file"].strip(),
                    input_mode=raw["input_mode"].strip(),
                    variation=raw["variation"].strip(),
                    reference_transcript=raw["reference_transcript"].strip(),
                    reference_translation_en=raw["reference_translation_en"].strip(),
                    category=raw["category"].strip(),
                    severity=int(severity) if severity else None,
                    pu_id=raw["pu_id"].strip(),
                    mentions_party=raw["mentions_party"].strip().lower() == "yes",
                    mentions_person=raw["mentions_person"].strip().lower() == "yes",
                    notes=raw["notes"],
                )
            )
    return rows
