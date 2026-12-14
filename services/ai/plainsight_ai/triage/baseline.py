"""The organisers' baseline: TF-IDF with logistic regression.

It trains at start-up, in under a second, from the organisers' synthetic
incident reports plus synthetic paraphrases written for this project. No
pickled model sits in git. Nothing from `data/testset` is read here.

Severity: the starter data assigns severities almost at random within a
category, so the baseline returns the category's typical severity from
`categories.json`.
"""

from __future__ import annotations

import csv
import hashlib
import re
from pathlib import Path

from ..lists import Lists, load_lists, repo_root
from .base import RawTriage

PARAPHRASES = Path(__file__).resolve().parent / "data" / "paraphrases.csv"

# The starter descriptions end in a simulated place name ("at Imo L1-W2."). Left
# in, the model would learn place names as category signals.
_PLACE = re.compile(r"\b(?:at|in)\s+[A-Z][A-Za-z ]*L\d+-W\d+\b|\bSIM-\d{5}\b")


def strip_places(text: str) -> str:
    return _PLACE.sub(" ", text)


def load_training_rows(lists: Lists | None = None) -> list[tuple[str, str]]:
    """(text, category) pairs from the starter reports and our paraphrases."""
    lists = lists or load_lists()
    known = {c.id for c in lists.categories}
    rows: list[tuple[str, str]] = []
    starter = repo_root() / "data" / "starter" / "incident_reports_synthetic.csv"
    with starter.open(encoding="utf-8", newline="") as handle:
        for row in csv.DictReader(handle):
            if row["category"] in known:
                rows.append((strip_places(row["description"]), row["category"]))
    with PARAPHRASES.open(encoding="utf-8", newline="") as handle:
        for row in csv.DictReader(handle):
            if row["category"] not in known:
                raise ValueError(
                    "paraphrases.csv names a category outside categories.json"
                )
            rows.append((row["text"], row["category"]))
    return rows


class BaselineTriage:
    """Word and character n-gram TF-IDF into a logistic regression."""

    model_id = "plainsight/tfidf-logreg-baseline"

    def __init__(self, rows: list[tuple[str, str]] | None = None) -> None:
        self._rows = rows
        self._pipeline: object | None = None
        self._lists = load_lists()
        self.model_version = "unloaded"

    def load(self) -> None:
        import sklearn
        from sklearn.feature_extraction.text import TfidfVectorizer
        from sklearn.linear_model import LogisticRegression
        from sklearn.pipeline import FeatureUnion, Pipeline

        rows = self._rows if self._rows is not None else load_training_rows(self._lists)
        # Duplicates carry no information and would let the templates swamp the paraphrases.
        rows = sorted(set(rows))
        digest = hashlib.sha256()
        for text, category in rows:
            digest.update(f"{category}\t{text}\n".encode())
        self.model_version = (
            f"sklearn-{sklearn.__version__}+data.{digest.hexdigest()[:12]}"
        )

        features = FeatureUnion(
            [
                (
                    "word",
                    TfidfVectorizer(
                        lowercase=True, ngram_range=(1, 2), sublinear_tf=True
                    ),
                ),
                (
                    "char",
                    TfidfVectorizer(
                        lowercase=True,
                        analyzer="char_wb",
                        ngram_range=(3, 5),
                        sublinear_tf=True,
                    ),
                ),
            ]
        )
        pipeline = Pipeline(
            [
                ("features", features),
                (
                    "model",
                    LogisticRegression(C=10.0, max_iter=2000, random_state=20261201),
                ),
            ]
        )
        pipeline.fit([text for text, _ in rows], [category for _, category in rows])
        self._pipeline = pipeline

    def classify(self, text_en: str) -> RawTriage:
        if self._pipeline is None:
            raise RuntimeError("load() the baseline before classify()")
        pipeline = self._pipeline
        probabilities = pipeline.predict_proba([text_en])[0]  # type: ignore[attr-defined]
        best = int(probabilities.argmax())
        category_id = str(pipeline.classes_[best])  # type: ignore[attr-defined]
        category = self._lists.category(category_id)
        return RawTriage(
            category=category_id,
            severity=category.typical_severity if category else None,
            confidence=float(probabilities[best]),
        )
