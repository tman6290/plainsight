"""Paths, run metadata, statistics and result files, shared by every suite.

Each results file holds the git commit, the model ids, the hardware and the
run time beside the numbers. The numbers themselves never depend on the clock,
so a second run with the same seed writes the same tables.
"""

from __future__ import annotations

import json
import math
import os
import platform
import random
import subprocess
import time
from collections.abc import Callable, Sequence
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

EVAL = Path(__file__).resolve().parents[1]
ROOT = EVAL.parent
RESULTS = EVAL / "results"
DATA = EVAL / "data"
SERVICE = ROOT / "services" / "ai"
DEFAULT_SEED = 20261207
# Bootstrap resamples. Enough for a stable 95% interval on 25 to 300 items.
RESAMPLES = 2000


# --- Run metadata --------------------------------------------------------------


def git_commit() -> str:
    try:
        head = subprocess.run(
            ["git", "rev-parse", "HEAD"],
            cwd=ROOT,
            capture_output=True,
            text=True,
            check=True,
        ).stdout.strip()
        dirty = subprocess.run(
            ["git", "status", "--porcelain", "--untracked-files=no"],
            cwd=ROOT,
            capture_output=True,
            text=True,
            check=True,
        ).stdout.strip()
        return head + ("+uncommitted" if dirty else "")
    except (OSError, subprocess.CalledProcessError):
        return "unknown"


def hardware() -> dict[str, object]:
    info: dict[str, object] = {
        "os": f"{platform.system()} {platform.release()}",
        "machine": platform.machine(),
        "cpu": platform.processor() or "unknown",
        "cpu_count": os.cpu_count(),
        "python": platform.python_version(),
        "gpu": None,
    }
    try:
        out = subprocess.run(
            ["nvidia-smi", "--query-gpu=name,memory.total", "--format=csv,noheader"],
            capture_output=True,
            text=True,
            timeout=10,
            check=True,
        ).stdout.strip()
        info["gpu"] = out.splitlines()[0] if out else None
    except (OSError, subprocess.SubprocessError):
        pass
    return info


@dataclass
class Run:
    """One invocation of run_all: the seed and the shared metadata."""

    seed: int
    started: float
    commit: str
    hardware: dict[str, object]

    @classmethod
    def start(cls, seed: int) -> Run:
        return cls(
            seed=seed,
            started=time.perf_counter(),
            commit=git_commit(),
            hardware=hardware(),
        )

    def rng(self, salt: str) -> random.Random:
        """A generator per suite and purpose, so adding one suite moves no other number."""
        return random.Random(f"{self.seed}:{salt}")


def write_result(
    name: str,
    run: Run,
    *,
    status: str,
    models: list[dict[str, str]],
    data: dict[str, Any],
    seconds: float,
    note: str = "",
) -> dict[str, Any]:
    """Write eval/results/<name>.json. `status` is ok, waiting_for_data, skipped or failed."""
    RESULTS.mkdir(parents=True, exist_ok=True)
    doc = {
        "suite": name,
        "status": status,
        "note": note,
        "seed": run.seed,
        "git_commit": run.commit,
        "models": models,
        "hardware": run.hardware,
        "run_seconds": round(seconds, 2),
        "finished_at": datetime.now(UTC).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "data": data,
    }
    path = RESULTS / f"{name}.json"
    path.write_text(
        json.dumps(doc, indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8",
        newline="\n",
    )
    return doc


def read_result(name: str) -> dict[str, Any] | None:
    path = RESULTS / f"{name}.json"
    if not path.exists():
        return None
    return json.loads(path.read_text(encoding="utf-8"))


# --- Statistics ----------------------------------------------------------------


@dataclass(frozen=True)
class Interval:
    value: float
    low: float
    high: float
    n: int

    def as_dict(self) -> dict[str, float | int]:
        return {"value": self.value, "low": self.low, "high": self.high, "n": self.n}


def wilson(successes: int, n: int, z: float = 1.96) -> Interval | None:
    """Share with a Wilson score 95% interval. Sound for small n and for 0 or n."""
    if n == 0:
        return None
    p = successes / n
    denom = 1 + z * z / n
    centre = (p + z * z / (2 * n)) / denom
    half = z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / denom
    return Interval(
        round(p, 4),
        round(max(0.0, centre - half), 4),
        round(min(1.0, centre + half), 4),
        n,
    )


def bootstrap(
    items: Sequence[Any],
    metric: Callable[[Sequence[Any]], float | None],
    rng: random.Random,
    resamples: int = RESAMPLES,
) -> Interval | None:
    """Metric over `items` with a 95% percentile bootstrap interval, resampling items."""
    n = len(items)
    if n == 0:
        return None
    value = metric(items)
    if value is None:
        return None
    samples: list[float] = []
    for _ in range(resamples):
        draw = [items[rng.randrange(n)] for _ in range(n)]
        got = metric(draw)
        if got is not None:
            samples.append(got)
    if not samples:
        return Interval(round(value, 4), round(value, 4), round(value, 4), n)
    samples.sort()
    low = samples[int(0.025 * (len(samples) - 1))]
    high = samples[math.ceil(0.975 * (len(samples) - 1))]
    return Interval(round(value, 4), round(low, 4), round(high, 4), n)


def median(values: Sequence[float]) -> float | None:
    if not values:
        return None
    ordered = sorted(values)
    mid = len(ordered) // 2
    return ordered[mid] if len(ordered) % 2 else (ordered[mid - 1] + ordered[mid]) / 2


def interval_or_none(interval: Interval | None) -> dict[str, float | int] | None:
    return interval.as_dict() if interval else None
