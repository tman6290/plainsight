"""Categories, the severity scale and language codes.

The JSON files in `packages/shared/data` are the one source. TypeScript reads
the same files. No category list is written out anywhere else.
"""

from __future__ import annotations

import json
import os
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path


def repo_root() -> Path:
    """The repo root, or the folder `PLAINSIGHT_ROOT` names (the Docker image sets it)."""
    override = os.environ.get("PLAINSIGHT_ROOT")
    return Path(override) if override else Path(__file__).resolve().parents[3]


@dataclass(frozen=True)
class Category:
    id: str
    label: str
    description: str
    typical_severity: int


@dataclass(frozen=True)
class Lists:
    categories: tuple[Category, ...]
    severity_levels: tuple[int, ...]
    severity_labels: tuple[str, ...]
    languages: tuple[str, ...]

    def category(self, category_id: str) -> Category | None:
        return next((c for c in self.categories if c.id == category_id), None)


@lru_cache(maxsize=1)
def load_lists() -> Lists:
    data = repo_root() / "packages" / "shared" / "data"
    categories = json.loads((data / "categories.json").read_text(encoding="utf-8"))
    languages = json.loads((data / "languages.json").read_text(encoding="utf-8"))
    return Lists(
        categories=tuple(
            Category(c["id"], c["label"], c["description"], int(c["typical_severity"]))
            for c in categories["categories"]
        ),
        severity_levels=tuple(int(s["level"]) for s in categories["severity"]),
        severity_labels=tuple(str(s["label"]) for s in categories["severity"]),
        languages=tuple(str(lang["code"]) for lang in languages["languages"]),
    )
