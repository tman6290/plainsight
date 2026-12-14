"""The interface each triage model sits behind, and the guard on its output.

A model proposes. `finalise` decides what leaves the service (S6.3):

- a category outside `categories.json` becomes an abstention;
- a severity outside the scale becomes an abstention;
- confidence under the threshold becomes an abstention;
- the reason line is built here from the category's own description. No model
  writes it, so it accuses no one and repeats no name from the report.
"""

from __future__ import annotations

import math
from dataclasses import dataclass
from typing import Protocol

from ..lists import Lists

MAX_REASON_CHARS = 300


@dataclass(frozen=True)
class RawTriage:
    """What a model proposed, unchecked."""

    category: object
    severity: object
    confidence: object


@dataclass(frozen=True)
class Triage:
    category: str | None
    severity: int | None
    confidence: float
    reason: str
    abstained: bool
    model_id: str
    model_version: str

    def as_dict(self) -> dict[str, object]:
        return {
            "category": self.category,
            "severity": self.severity,
            "confidence": self.confidence,
            "reason": self.reason,
            "abstained": self.abstained,
            "model_id": self.model_id,
            "model_version": self.model_version,
        }


class TriageModel(Protocol):
    model_id: str
    model_version: str

    def load(self) -> None: ...

    def classify(self, text_en: str) -> RawTriage:
        """Propose a category and severity for a report in English.

        `text_en` is untrusted data (S6.2). An implementation that builds a
        prompt keeps it apart from the instructions.
        """
        ...


def _confidence(value: object) -> float:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return 0.0
    number = float(value)
    if math.isnan(number):
        return 0.0
    return min(1.0, max(0.0, number))


def finalise(
    raw: RawTriage,
    *,
    lists: Lists,
    threshold: float,
    model_id: str,
    model_version: str,
) -> Triage:
    confidence = round(_confidence(raw.confidence), 4)
    category = lists.category(raw.category) if isinstance(raw.category, str) else None
    severity = raw.severity
    severity_ok = (
        isinstance(severity, int)
        and not isinstance(severity, bool)
        and severity in lists.severity_levels
    )

    def abstain(reason: str) -> Triage:
        return Triage(None, None, confidence, reason, True, model_id, model_version)

    if category is None or not severity_ok:
        return abstain(
            "No category from the fixed list fits. A coordinator must read this report."
        )
    if confidence < threshold:
        return abstain(
            "The confidence is too low for a suggestion. A coordinator must read this report."
        )
    assert isinstance(severity, int)
    reason = f"Reads like {category.label.lower()}: {category.description}"
    return Triage(
        category.id,
        severity,
        confidence,
        reason[:MAX_REASON_CHARS],
        False,
        model_id,
        model_version,
    )


def no_text(model_id: str, model_version: str) -> Triage:
    """The result for a report with no usable words (silence, noise, an empty transcript)."""
    return Triage(
        None,
        None,
        0.0,
        "No clear speech or text was found. A coordinator must check this report.",
        True,
        model_id,
        model_version,
    )


def unreliable(model_id: str, model_version: str, stage: str) -> Triage:
    """The result when the transcript or the translation failed its checks.

    `stage` is "transcript" or "translation". No category is suggested from
    text the service does not trust.
    """
    action = (
        "listen to the recording" if stage == "transcript" else "read the original text"
    )
    return Triage(
        None,
        None,
        0.0,
        f"The {stage} failed its checks and may be wrong. A coordinator must {action}.",
        True,
        model_id,
        model_version,
    )
