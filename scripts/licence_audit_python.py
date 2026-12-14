"""Lists the licence of each Python package the model service and the
evaluation install, direct and transitive, from the installed metadata.

    eval/.venv/Scripts/python scripts/licence_audit_python.py

Writes scripts/licences-python.json, which `npm run licence:audit` reads and
judges. Run it again after a change to services/ai/requirements.txt or
eval/requirements.txt: the file records a hash of both, and the audit fails
when the hash is stale.
"""

from __future__ import annotations

import hashlib
import json
import re
from importlib import metadata
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
REQUIREMENT_FILES = ("services/ai/requirements.txt", "eval/requirements.txt")
# Installed before the requirement files, from the PyTorch index.
EXTRA_ROOTS = ("torch",)
OUT = ROOT / "scripts" / "licences-python.json"


def canonical(name: str) -> str:
    return re.sub(r"[-_.]+", "-", name).lower()


def requirements_hash() -> str:
    digest = hashlib.sha256()
    for name in REQUIREMENT_FILES:
        text = (ROOT / name).read_text(encoding="utf-8").replace("\r\n", "\n")
        digest.update(text.encode("utf-8"))
    return digest.hexdigest()


def direct_names() -> dict[str, set[str]]:
    names: dict[str, set[str]] = {}
    for file in REQUIREMENT_FILES:
        for line in (ROOT / file).read_text(encoding="utf-8").splitlines():
            line = line.split("#", 1)[0].strip()
            if line:
                name = canonical(re.split(r"[=<>!~\[; ]", line, maxsplit=1)[0])
                names.setdefault(name, set()).add(file)
    for name in EXTRA_ROOTS:
        names.setdefault(name, set()).update(REQUIREMENT_FILES)
    return names


def licence_of(dist: metadata.Distribution) -> str:
    meta = dist.metadata
    expression = meta.get("License-Expression")
    if expression:
        return expression.strip()
    classifiers = [
        value.split("::")[-1].strip()
        for value in meta.get_all("Classifier") or []
        if value.startswith("License ::")
    ]
    if classifiers:
        return " AND ".join(sorted(set(classifiers)))
    text = (meta.get("License") or "").strip()
    # A short licence field is a name. A long one is the licence text itself.
    if text and len(text) <= 60 and "\n" not in text:
        return text
    return "UNKNOWN"


def requires(dist: metadata.Distribution) -> list[str]:
    found = []
    for line in dist.requires or []:
        # Skip optional extras: they are installed only on request.
        if "extra ==" in line:
            continue
        found.append(canonical(re.split(r"[=<>!~\[; (]", line, maxsplit=1)[0]))
    return found


def main() -> None:
    direct = direct_names()
    seen: dict[str, dict[str, object]] = {}
    queue = sorted(direct)
    while queue:
        name = queue.pop()
        if name in seen:
            continue
        try:
            dist = metadata.distribution(name)
        except metadata.PackageNotFoundError:
            # A dependency for another platform or Python version.
            continue
        seen[name] = {
            "name": name,
            "version": dist.version,
            "licence": licence_of(dist),
            "direct": name in direct,
        }
        queue.extend(requires(dist))
    packages = [seen[name] for name in sorted(seen)]
    OUT.write_text(
        json.dumps(
            {"requirements_sha256": requirements_hash(), "packages": packages},
            indent=2,
            ensure_ascii=False,
        )
        + "\n",
        encoding="utf-8",
        newline="\n",
    )
    print(f"{len(packages)} packages written to {OUT.relative_to(ROOT).as_posix()}")


if __name__ == "__main__":
    main()
