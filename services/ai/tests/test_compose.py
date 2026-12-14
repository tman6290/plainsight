"""S6.1: Docker Compose publishes no host port for the model service."""

from __future__ import annotations

from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parents[3]


def _ai(name: str) -> dict[str, object]:
    return yaml.safe_load((ROOT / name).read_text(encoding="utf-8"))["services"]["ai"]


def test_ai_service_publishes_no_port() -> None:
    for name in ("docker-compose.yml", "docker-compose.gpu.yml"):
        service = _ai(name)
        assert "ports" not in service, name
        assert service.get("network_mode") != "host", name


def test_ai_service_runs_with_limits_and_no_privileges() -> None:
    service = _ai("docker-compose.yml")
    assert service["cap_drop"] == ["ALL"]
    assert "no-new-privileges:true" in service["security_opt"]
    assert service["cpus"] and service["mem_limit"] and service["pids_limit"]
    dockerfile = (ROOT / "services" / "ai" / "Dockerfile").read_text(encoding="utf-8")
    assert "\nUSER ai\n" in dockerfile
