from fastapi.testclient import TestClient

from backend import db as store
from backend.app import app
from backend.config import triage_tier
from backend.signals import priority


def test_tier_thresholds_follow_configured_score_boundaries():
    assert triage_tier(31) == "contact_today"
    assert triage_tier(30) == "keep_an_eye"
    assert triage_tier(11) == "keep_an_eye"
    assert triage_tier(10) == "doing_fine"
    assert triage_tier(0) == "doing_fine"


def test_short_no_contact_reason_is_hidden_when_other_reason_exists():
    signal = priority({"elder_id": "demo", "days_since_human_contact": 5, "missed_doses_3d": 1})
    assert any("missed dose" in text for text in signal.reason_texts())
    assert not any("No human contact" in text for text in signal.reason_texts())


def test_no_contact_reason_is_shown_alone_or_after_seven_days():
    alone = priority({"elder_id": "demo", "days_since_human_contact": 5})
    extended = priority({"elder_id": "demo", "days_since_human_contact": 7, "missed_doses_3d": 1})
    assert any("No human contact" in text for text in alone.reason_texts())
    assert any("No human contact" in text for text in extended.reason_texts())


def test_triage_api_includes_configured_tiers(monkeypatch, tmp_path):
    monkeypatch.setattr(store, "DB_PATH", tmp_path / "tiers.db")
    store.seed_demo()
    client = TestClient(app)

    rows = {row["elder"]["id"]: row for row in client.get("/api/triage").json()}
    assert rows["somsri"]["tier"] == "contact_today"
    # Duang's three unanswered calls and open missed-call alert place her in
    # the contact-today tier under the configured score boundaries.
    assert rows["duang"]["tier"] == "contact_today"
    assert rows["boonmee"]["tier"] == "doing_fine"
    assert not any("No human contact" in reason for reason in rows["duang"]["reasons"])
    assert any("No human contact" in reason for reason in rows["boonmee"]["reasons"])
