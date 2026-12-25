"""S6.1: Docker Compose publishes no host port for the model service. Also: invite links follow the ports."""

from __future__ import annotations

from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parents[3]


def _ai(name: str) -> dict[str, object]:
    return yaml.safe_load((ROOT / name).read_text(encoding="utf-8"))["services"]["ai"]


def test_invite_links_follow_the_observer_port() -> None:
    """Final audit: with OBSERVER_PORT or DASHBOARD_PORT changed, as the README allows,
    the dashboard's invite links opened the dashboard itself."""
    compose = yaml.safe_load((ROOT / "docker-compose.yml").read_text(encoding="utf-8"))
    services = compose["services"]
    origin = services["web"]["build"]["args"]["OBSERVER_ORIGIN"]
    assert origin == "http://localhost:${OBSERVER_PORT:-5173}"
    # The same address as the seeded invites, and one the web container publishes.
    assert origin == services["demo"]["environment"]["DEMO_OBSERVER_URL"]
    assert "127.0.0.1:${OBSERVER_PORT:-5173}:8080" in services["web"]["ports"]


def test_only_the_one_off_steps_hold_the_owner_login() -> None:
    """S10.2: the API answers requests, so its container gets the restricted login alone."""
    services = yaml.safe_load((ROOT / "docker-compose.yml").read_text(encoding="utf-8"))["services"]
    api = services["api"]["environment"]
    assert "plainsight_app:" in api["API_DATABASE_URL"]
    assert "DATABASE_URL" not in api
    assert not any("POSTGRES_PASSWORD" in str(value) for value in api.values())
    for one_off in ("setup", "demo"):
        assert "DATABASE_URL" in services[one_off]["environment"], one_off


def test_ai_service_starts_as_many_threads_as_it_has_cpus() -> None:
    """Final audit: PyTorch counted the host's 16 cores inside a 4-CPU limit."""
    service = _ai("docker-compose.yml")
    environment = service["environment"]
    assert isinstance(environment, dict)
    assert environment["OMP_NUM_THREADS"] == service["cpus"] == "${AI_CPUS:-4}"
    # The hosted overlay sets its limit from the same variable.
    assert _ai("deploy/azure/compose.azure.yml")["cpus"] == service["cpus"]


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
