"""Front-end bundle sizes: JavaScript the first page load pulls, gzipped.

Builds both apps (`npm run build`), reads each `dist/index.html`, and gzips
(level 9) every script and module preload it names. The observer budget is
200 KB on first load (CLAUDE.md). Lazy chunks count in "all JavaScript" only.
"""

from __future__ import annotations

import gzip
import re
import shutil
import subprocess
import time
from pathlib import Path
from typing import Any

from .common import ROOT, Run, write_result

APPS = {"observer": "@plainsight/observer", "dashboard": "@plainsight/dashboard"}
BUDGET_KB = 200
SCRIPT = re.compile(
    r'<(?:script[^>]*\bsrc|link[^>]*rel="modulepreload"[^>]*\bhref)="([^"]+\.js)"'
)


def gz_kb(path: Path) -> float:
    return len(gzip.compress(path.read_bytes(), compresslevel=9, mtime=0)) / 1000


def measure(dist: Path) -> dict[str, Any]:
    html = (dist / "index.html").read_text(encoding="utf-8")
    first = sorted(set(SCRIPT.findall(html)))
    all_js = sorted(dist.rglob("*.js"))
    return {
        "first_load_files": first,
        "first_load_gzip_kb": round(sum(gz_kb(dist / f.lstrip("/")) for f in first), 1),
        "all_js_gzip_kb": round(sum(gz_kb(p) for p in all_js), 1),
        "files": len(all_js),
    }


def run(run_: Run, *, build: bool = True) -> dict[str, Any]:
    started = time.perf_counter()
    npm = shutil.which("npm")
    apps: dict[str, Any] = {}
    for app, workspace in APPS.items():
        if build:
            if npm is None:
                raise RuntimeError("npm is not on PATH")
            subprocess.run(
                [npm, "run", "build", "-w", workspace],
                cwd=ROOT,
                check=True,
                capture_output=True,
            )
        apps[app] = measure(ROOT / "apps" / app / "dist")
    return write_result(
        "bundle",
        run_,
        status="ok",
        models=[],
        data={
            "apps": apps,
            "budget_kb": BUDGET_KB,
            "within_budget": apps["observer"]["first_load_gzip_kb"] <= BUDGET_KB,
        },
        seconds=time.perf_counter() - started,
    )
