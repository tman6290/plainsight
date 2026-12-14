"""Design and accessibility audit of both apps (run_all --live).

Starts the production builds with `vite preview` (ports 5173 and 5174, the
origins the API allows), mints a single-use invite as the eval admin, and runs
`design_audit.mjs` in headless Chrome. Each mismatch with `design/DESIGN.md`
sections 6 and 9 becomes a bug in `eval/results/design_bugs.md`, one per rule
and page, with the widths where it shows.

Needs: the database and the API running, the builds (the bundle suite makes
them), Chrome, and the browser tools in var/evaltools (see design_audit.mjs).
"""

from __future__ import annotations

import json
import os
import re
import shutil
import subprocess
import tempfile
import time
from collections import defaultdict
from pathlib import Path
from typing import Any

import httpx

from . import common
from .common import ROOT, Run, median, write_result

TOOLS = ROOT / "var" / "evaltools"
CHROME_PATHS = [
    Path(os.environ.get("AUDIT_CHROME", "")),
    Path("C:/Program Files/Google/Chrome/Application/chrome.exe"),
    Path("/usr/bin/google-chrome"),
    Path("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"),
]
APPS = {"observer": 5173, "dashboard": 5174}

# Findings recorded and not logged as bugs: they match the design screen
# itself, or they sit inside a browser widget the page cannot style.
# (app, page, rule prefix, pattern each finding in the detail must match, reason)
ACCEPTED = [
    (
        "dashboard",
        "review",
        "9: focus ring",
        r"audio\.player__audio: .*",
        (
            "The browser's own audio player. Its inner buttons draw the browser's focus "
            "indicator, which the page cannot style. Tofa's keyboard check covers it."
        ),
    ),
    (
        "observer",
        "unit",
        "6: observer bottom navigation",
        "",
        "design/screens/observer-02-polling-unit shows the unit picker as a step with no navigation bar.",
    ),
    (
        "observer",
        "*",
        "6: 8 px between tap targets",
        r'a\.nav__item "[^"]*" / a\.nav__item "[^"]*" 0px',
        (
            "observer-03 and observer-05 draw the tab bar as a three-column grid with no gap. "
            "The written rule asks for 8 px: Tofa and Bunmi to settle which wins."
        ),
    ),
    (
        "observer",
        "*",
        "6: 8 px between tap targets",
        r'a\.nav__item "[^"]*" / a\.nav__item "[^"]*" 4px',
        (
            "observer-07 (desktop) draws the sidebar links 4 px apart. "
            "The written rule asks for 8 px: Tofa and Bunmi to settle which wins."
        ),
    ),
    (
        "dashboard",
        "*",
        "6: 8 px between tap targets",
        r'a\.nav-item "[^"]*" / a\.nav-item "[^"]*" 4px',
        (
            "dashboard-02 to dashboard-05 draw the sidebar links 4 px apart. "
            "The written rule asks for 8 px: Tofa and Bunmi to settle which wins."
        ),
    ),
    (
        "dashboard",
        "review",
        "6: 8 px between tap targets",
        r'button\.severity-picker__btn "[^"]*" / button\.severity-picker__btn "[^"]*" 6px',
        (
            "dashboard-03 and dashboard-06 draw the five severity buttons 6 px apart. "
            "The written rule asks for 8 px: Tofa and Bunmi to settle which wins."
        ),
    ),
]


def _accepted(app: str, page: str, issue: dict[str, str]) -> str | None:
    """The reason(s) when every finding in the detail matches an accepted entry."""
    entries = [
        (text, reason)
        for a_app, a_page, rule, text, reason in ACCEPTED
        if a_app == app and a_page in (page, "*") and issue["rule"].startswith(rule)
    ]
    if not entries:
        return None
    if any(not text for text, _ in entries):
        return next(reason for text, reason in entries if not text)
    reasons: list[str] = []
    for part in (p.strip() for p in issue["detail"].split(";")):
        match = next(
            (reason for text, reason in entries if re.fullmatch(text, part)), None
        )
        if match is None:
            return None
        if match not in reasons:
            reasons.append(match)
    return " ".join(reasons)


def _wait(url: str, seconds: float = 60) -> None:
    deadline = time.time() + seconds
    while time.time() < deadline:
        try:
            if httpx.get(url, timeout=2).status_code < 500:
                return
        except httpx.HTTPError:
            pass
        time.sleep(0.5)
    raise TimeoutError(f"{url} did not answer")


def run(run_: Run) -> dict[str, Any]:
    started = time.perf_counter()
    if not (TOOLS / "node_modules" / "playwright-core").exists():
        raise RuntimeError(
            "browser tools missing: see eval/harness/design_audit.mjs for the install line"
        )
    chrome = next(
        (p for p in CHROME_PATHS if str(p) not in ("", ".") and p.exists()), None
    )
    if chrome is None:
        raise RuntimeError("Chrome not found; set AUDIT_CHROME")
    import importlib.util

    spec = importlib.util.spec_from_file_location(
        "pipeline_run", common.EVAL / "pipeline" / "run.py"
    )
    assert spec and spec.loader
    pipeline = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(pipeline)

    api = os.environ.get("PLAINSIGHT_API", "http://127.0.0.1:4000")
    password = pipeline.create_admin()
    client = httpx.Client(base_url=api, timeout=30)
    try:
        response = client.post(
            "/v1/session",
            json={"username": pipeline.ADMIN, "password": password},
            headers={"Origin": pipeline.DASHBOARD_ORIGIN},
        )
        response.raise_for_status()
        cookie = next(
            h.split(";", 1)[0]
            for h in response.headers.get_list("set-cookie")
            if h.startswith(pipeline.SESSION_COOKIE)
        )
        invite = client.post(
            "/v1/invites",
            json={"count": 1},
            headers={
                "Origin": pipeline.DASHBOARD_ORIGIN,
                "Cookie": cookie,
                pipeline.CSRF_HEADER: response.json()["csrf_token"],
            },
        )
        invite.raise_for_status()
        code = invite.json()["invites"][0]["code"]
    finally:
        client.close()

    npm = shutil.which("npm")
    assert npm is not None
    servers = [
        subprocess.Popen(
            [npm, "run", "preview", "-w", f"@plainsight/{app}"],
            cwd=ROOT,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
        for app in APPS
    ]
    try:
        for port in APPS.values():
            _wait(f"http://localhost:{port}/")
        env = {
            **os.environ,
            "AUDIT_OBSERVER": "http://localhost:5173",
            "AUDIT_DASHBOARD": "http://localhost:5174",
            "AUDIT_INVITE": code,
            "AUDIT_USERNAME": pipeline.ADMIN,
            "AUDIT_PASSWORD": password,
            "AUDIT_CHROME": str(chrome),
            "AUDIT_TOOLS": str(TOOLS),
        }
        done = subprocess.run(
            ["node", str(Path(__file__).with_suffix(".mjs"))],
            env=env,
            capture_output=True,
            text=True,
            encoding="utf-8",
            check=False,
            timeout=1800,
        )
        if done.returncode != 0:
            raise RuntimeError(f"design_audit.mjs failed: {done.stderr[-2000:]}")
        out = done.stdout
        lighthouse = [
            _lighthouse("observer", "http://localhost:5173/", False, chrome),
            _lighthouse("dashboard", "http://localhost:5174/", True, chrome),
        ]
    finally:
        for server in servers:
            # npm on Windows starts a child shell: end the whole tree.
            if os.name == "nt":
                subprocess.run(
                    ["taskkill", "/PID", str(server.pid), "/T", "/F"],
                    capture_output=True,
                    check=False,
                )
            else:
                server.terminate()
    result = json.loads(out)
    states = [s for s in result["states"] if not s["page"].startswith("_")]
    keys = result.get("keys", [])
    # A failed keyboard check is a bug like a layout mismatch.
    states_with_keys = states + [
        {
            "app": k["app"],
            "page": "keyboard",
            "width": 1280 if "space" in k["check"] else 390,
            "issues": [{"rule": k["check"], "detail": k["detail"]}],
        }
        for k in keys
        if not k["passed"]
    ]
    bugs = _bugs(states_with_keys)
    accepted = sorted(
        {
            (s["app"], s["page"], i["rule"], reason)
            for s in states
            for i in s["issues"]
            if (reason := _accepted(s["app"], s["page"], i))
        }
    )
    _write_bugs(bugs, accepted)
    loads = [t["load"] for t in result["load3g"]]
    fcps = [t["fcp"] for t in result["load3g"] if t["fcp"] is not None]
    data = {
        "widths": [320, 390, 768, 1280, 1920],
        "checks": [
            "6: no horizontal scroll (each width)",
            "6: observer bottom navigation under 900 px, sidebar from 900 px",
            "6: dashboard menu button under 900 px, sidebar from 900 px",
            "6: tap targets 44 px and 8 px apart (each width)",
            "6: survives 200% text size (390 and 1280)",
            "9: focus ring 3 px blue-700 with 2 px offset, first 12 tab stops (390 and 1280)",
            "9: axe, WCAG 2.0, 2.1 and 2.2 A and AA rules (390 and 1280)",
            "9: record button by Enter (390) and by the space bar (1280, section 6)",
            "9: review shortcuts R and M open their dialogs; none fires while a text field has focus",
            "Lighthouse: performance, accessibility and best practices on each app's first screen",
        ],
        "not_checked": [
            "9: shortcuts C and E (they would record a review on the rehearsal database)",
            "9: status and alert announcements, reduced motion, colour-only cues (need a person or a screen reader)",
        ],
        "keys": keys,
        "lighthouse": lighthouse,
        "enrolled_at": next(
            (s.get("after") for s in result["states"] if s["page"] == "_enrolment"),
            None,
        ),
        "states": states,
        "bugs": bugs,
        "accepted": [
            {"app": a, "page": p, "rule": r, "reason": why} for a, p, r, why in accepted
        ],
        "first_load_3g": {
            "profile": "DevTools Fast 3G: 562.5 ms latency, 1.44 Mbit/s down, cache off, no service worker",
            "n": len(loads),
            "median_load_seconds": round(median(loads) or 0, 2),
            "median_fcp_seconds": round(median(fcps) or 0, 2) if fcps else None,
            "loads": [round(x, 2) for x in loads],
        },
    }
    return write_result(
        "design_audit",
        run_,
        status="ok",
        models=[],
        data=data,
        seconds=time.perf_counter() - started,
        note=f"Chrome headless, axe-core 4.14.1 and Lighthouse 13.6.0 from var/evaltools. {len(bugs)} bug(s) logged.",
    )


def _lighthouse(app: str, url: str, desktop: bool, chrome: Path) -> dict[str, Any]:
    """Lighthouse category scores (0 to 100) for the first screen a new user sees.

    Lighthouse's own throttling: a mobile profile for the observer app, the
    desktop preset for the dashboard. Performance moves between runs.
    """
    cli = TOOLS / "node_modules" / "lighthouse" / "cli" / "index.js"
    with tempfile.TemporaryDirectory() as folder:
        target = Path(folder) / "lighthouse.json"
        command = [
            "node", str(cli), url, "--output=json", f"--output-path={target}", "--quiet",
            "--only-categories=performance,accessibility,best-practices",
            "--chrome-flags=--headless=new --no-first-run",
        ]  # fmt: skip
        if desktop:
            command.append("--preset=desktop")
        # On Windows Lighthouse can fail to delete its Chrome profile after
        # writing the report; the report is what counts.
        subprocess.run(
            command,
            env={**os.environ, "CHROME_PATH": str(chrome)},
            capture_output=True,
            check=False,
            timeout=300,
        )
        if not target.exists():
            return {"app": app, "error": "Lighthouse wrote no report"}
        report = json.loads(target.read_text(encoding="utf-8"))
    scores = {
        key: None if value["score"] is None else round(value["score"] * 100)
        for key, value in report["categories"].items()
    }
    return {
        "app": app,
        "page": report.get("finalDisplayedUrl", url)
        .replace("http://localhost:5173", "")
        .replace("http://localhost:5174", "")
        or "/",
        "form_factor": "desktop" if desktop else "mobile",
        "lighthouse": report.get("lighthouseVersion"),
        **scores,
    }


def _bugs(states: list[dict[str, Any]]) -> list[dict[str, Any]]:
    grouped: dict[tuple[str, str, str], dict[str, Any]] = {}
    widths: dict[tuple[str, str, str], list[int]] = defaultdict(list)
    for s in states:
        for issue in s["issues"]:
            if _accepted(s["app"], s["page"], issue):
                continue
            key = (s["app"], s["page"], issue["rule"])
            widths[key].append(s["width"])
            grouped.setdefault(
                key,
                {
                    "app": s["app"],
                    "page": s["page"],
                    "rule": issue["rule"],
                    "detail": issue["detail"],
                },
            )
    bugs = []
    for n, (key, bug) in enumerate(sorted(grouped.items()), start=1):
        bugs.append({"id": f"D{n:02d}", **bug, "widths": sorted(set(widths[key]))})
    return bugs


def _write_bugs(
    bugs: list[dict[str, Any]], accepted: list[tuple[str, str, str, str]]
) -> None:
    lines = [
        "# Design audit bugs",
        "",
        "Generated by `python eval/run_all.py --live` from `eval/results/design_audit.json`. Do not edit by hand.",
        "Each row is a mismatch with `design/DESIGN.md`, sections 6 and 9. Fix worst first; each fix gets a test.",
        "",
        "| Bug | App | Page | Rule | Widths (px) | Detail |",
        "| --- | --- | --- | --- | --- | --- |",
    ]
    for b in bugs:
        parts = b["detail"].split("; ")
        more = f"; and {len(parts) - 4} more" if len(parts) > 4 else ""
        detail = ("; ".join(parts[:4]) + more).replace("|", "\\|")
        lines.append(
            f"| {b['id']} | {b['app']} | {b['page']} | {b['rule']} | {', '.join(map(str, b['widths']))} | {detail} |"
        )
    if not bugs:
        lines.append("| none | | | | | |")
    lines += [
        "",
        "## Recorded, not logged as bugs",
        "",
        "| App | Page | Rule | Why |",
        "| --- | --- | --- | --- |",
    ]
    lines += [f"| {a} | {p} | {r} | {why} |" for a, p, r, why in accepted] or [
        "| none | | | |"
    ]
    (common.RESULTS / "design_bugs.md").write_text(
        "\n".join(lines) + "\n", encoding="utf-8", newline="\n"
    )
