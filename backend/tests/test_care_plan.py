from fastapi.testclient import TestClient

from backend import db as store
from backend.app import app


def test_today_plan_uses_deterministic_signal_templates(monkeypatch, tmp_path):
    monkeypatch.setattr(store, "DB_PATH", tmp_path / "today-plan.db")
    monkeypatch.delenv("OPENAI_API_KEY", raising=False)
    store.seed_demo()

    response = TestClient(app).get("/api/todays-plan")

    assert response.status_code == 200
    plan = response.json()
    assert 1 <= len(plan) <= 3
    somsri = next(item for item in plan if item["elder"]["id"] == "somsri")
    assert "missed_doses" in somsri["reason_codes"]
    assert "refill_due" in somsri["reason_codes"]
    assert "running low" in somsri["explanation_en"]
    assert "ใกล้หมด" in somsri["explanation_th"]
    assert somsri["suggested_topics_en"]
    assert somsri["line_message_th"].startswith("สวัสดีค่ะ")
    assert "Hello," in somsri["line_message_en"]
