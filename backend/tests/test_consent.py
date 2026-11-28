from fastapi.testclient import TestClient

from backend import db as store
from backend.app import app


def _seeded_client(monkeypatch, tmp_path):
    monkeypatch.setattr(store, "DB_PATH", tmp_path / "test-doo.db")
    store.seed_demo()
    return TestClient(app)


def test_family_api_returns_only_sibling_consented_sections(monkeypatch, tmp_path) -> None:
    client = _seeded_client(monkeypatch, tmp_path)
    daughter = client.get("/api/family/somsri?contact_id=daughter_somsri")
    assert daughter.status_code == 200
    data = daughter.json()
    assert "summary" in data and "medications" in data and "mood_points" in data and "flags" in data
    assert "transcript" not in data
    assert "score" not in data.get("status", {})

    sibling = client.get("/api/family/somsri?contact_id=son_somsri")
    assert sibling.status_code == 200
    restricted = sibling.json()
    assert "summary" in restricted
    assert "mood_points" in restricted and "flags" in restricted
    assert "medications" not in restricted
    assert "transcript" not in restricted
    assert "status" not in restricted


def test_revoked_dashboard_access_is_enforced_server_side(monkeypatch, tmp_path) -> None:
    client = _seeded_client(monkeypatch, tmp_path)
    saved = client.patch("/api/demo/consent", json={
        "elder_id": "somsri", "contact_id": "daughter_somsri",
        "dashboard_access": True, "summary_access": False,
        "medication_access": True, "mood_access": False,
        "flags_access": False, "transcript_access": True,
        "digest_consent": False,
    })
    assert saved.status_code == 200
    data = client.get("/api/family/somsri?contact_id=daughter_somsri").json()
    assert "summary" not in data and "mood_points" not in data and "flags" not in data
    assert "medications" in data and "transcript" in data

    revoked = client.patch("/api/demo/consent", json={
        "elder_id": "somsri", "contact_id": "daughter_somsri", "dashboard_access": False,
    })
    assert revoked.status_code == 200
    assert revoked.json()["permissions"]["transcript_access"] is False
    blocked = client.get("/api/family/somsri?contact_id=daughter_somsri")
    assert blocked.status_code == 403


def test_seed_story_order_and_simulation_are_repeatable(monkeypatch, tmp_path) -> None:
    client = _seeded_client(monkeypatch, tmp_path)
    queue = client.get("/api/triage").json()
    assert len(queue) == 8
    assert queue[0]["elder"]["id"] == "somsri"
    assert any("Fall reported" in reason for row in queue for reason in row["reasons"])
    assert next(row for row in queue if row["elder"]["id"] == "duang")["missed_call_streak"] >= 3

    first = client.post("/api/demo/simulate-next-day").json()
    second = client.post("/api/demo/simulate-next-day").json()
    assert first["created_for"] and second["already_simulated"] is True
