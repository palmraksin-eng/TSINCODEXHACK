import json
from contextlib import closing
from datetime import datetime, timezone

import pytest
from fastapi.testclient import TestClient

from backend import db as store
from backend import signals
from backend.app import app


@pytest.fixture
def client(monkeypatch, tmp_path):
    monkeypatch.setattr(store, "DB_PATH", tmp_path / "test-doo.db")
    monkeypatch.delenv("DEMO_ELDER_ID", raising=False)
    store.seed_demo()
    with TestClient(app) as api:
        yield api


@pytest.fixture
def answered():
    at = datetime.now(timezone.utc).isoformat()
    elder_line = "วันนี้รู้สึกไม่ค่อยดีค่ะ ลืมยาความดันค่ะ กินยาเบาหวานแล้ว ปวดหลังนิดหน่อยค่ะ"
    return {
        "id": "voice-answered",
        "elderId": "yai-boonmee",
        "startedAt": at,
        "endedAt": at,
        "status": "answered",
        "transcript": [
            {"itemId": "q", "speaker": "ai", "text": "วันนี้เป็นอย่างไรบ้างคะ", "at": at},
            {"itemId": "a", "speaker": "elder", "text": elder_line, "at": at},
        ],
        "extraction": {
            "summary": "She reported back pain and said she felt low. She reported missing her blood pressure pill.",
            "medication": [
                {"name": "ยาความดัน", "status": "not_taken", "evidence": "ลืมยาความดันค่ะ"},
                {"name": "METFORMIN", "status": "taken", "evidence": "กินยาเบาหวานแล้ว"},
                {"name": "Unseeded medicine", "status": "unclear", "evidence": None},
            ],
            "mood": {"score": 2, "reason": "She reported feeling low.", "evidence": "วันนี้รู้สึกไม่ค่อยดีค่ะ"},
            "issues": [{"description": "Back pain", "evidence": "ปวดหลังนิดหน่อยค่ะ"}],
            "appointments": [],
        },
    }


def test_answered_ingest_and_consent(client, answered, caplog):
    reply = client.post("/api/calls", json=answered)
    assert reply.status_code == 200
    assert reply.json() == {"status": "recorded", "call_id": "voice-answered", "elder_id": "somsri"}
    assert client.post("/api/calls", json=answered).json()["status"] == "already_recorded"

    with closing(store.connect()) as db:
        row = db.execute("SELECT * FROM calls WHERE id=?", (answered["id"],)).fetchone()
        assert (row["answered"], row["mode"]) == (1, "voice")
        assert row["summary_en"] == row["summary_th"] == answered["extraction"]["summary"]
        assert row["transcript_th"] == "\n".join(
            f"{label}: {turn['text']}"
            for label, turn in zip(("AI", "ผู้สูงอายุ"), answered["transcript"], strict=True)
        )
        assert json.loads(row["extraction_json"]) == answered["extraction"]
        doses = db.execute(
            "SELECT medication_id,status,source FROM dose_events WHERE call_id=? ORDER BY medication_id",
            (answered["id"],),
        ).fetchall()
        assert [tuple(dose) for dose in doses] == [
            ("amlodipine", "missed", "call"),
            ("metformin", "taken", "call"),
        ]
        mood = db.execute("SELECT * FROM mood_points WHERE call_id=?", (answered["id"],)).fetchone()
        assert (mood["concern_score"], mood["status"], mood["top_emotion"]) == (0.75, "watch", "self-reported")

    assert "Unseeded medicine" in caplog.text
    shared = client.get("/api/family/somsri?contact_id=daughter_somsri").json()
    reports = {
        med["name"]: [(event["scheduled_at"], event["status"]) for event in med["events"] if event["source"] == "call"]
        for med in shared["medications"]
    }
    assert reports == {
        "Amlodipine": [(answered["startedAt"], "missed")],
        "Metformin": [(answered["startedAt"], "taken")],
    }
    family = client.get("/api/family/somsri?contact_id=son_somsri").json()
    assert family["summary"]["summary_en"] == answered["extraction"]["summary"]
    assert any(flag["kind"] == "low_mood_missed_dose" for flag in family["flags"])
    assert "mood_points" in family
    assert "medications" not in family and "transcript" not in family and "status" not in family
    assert client.get("/api/family/mali?contact_id=son_somsri").status_code == 404


def test_no_answer_status_and_record_share_idempotence(client, answered, monkeypatch):
    monkeypatch.setenv("DEMO_ELDER_ID", "mali")
    event = {"callId": "missed-voice", "elderId": "yai-boonmee", "status": "no_answer", "at": answered["startedAt"]}
    assert client.post("/api/call-status", json=event).json() == {
        "status": "recorded", "call_id": "missed-voice", "elder_id": "mali",
    }
    missed = {**answered, "id": event["callId"], "status": "no_answer", "extraction": None}
    assert client.post("/api/calls", json=missed).json()["status"] == "already_recorded"
    failed = {**missed, "id": "failed-voice", "status": "failed"}
    assert client.post("/api/calls", json=failed).json()["status"] == "recorded"

    with closing(store.connect()) as db:
        rows = db.execute(
            "SELECT answered,transcript_th,summary_en,red_flags_json FROM calls WHERE id IN (?,?)",
            (missed["id"], failed["id"]),
        ).fetchall()
        assert [tuple(row) for row in rows] == [(0, "", "", "[]"), (0, "", "", "[]")]
        assert db.execute("SELECT 1 FROM dose_events WHERE call_id IN (?,?)", (missed["id"], failed["id"])).fetchone() is None
        assert db.execute("SELECT 1 FROM mood_points WHERE call_id IN (?,?)", (missed["id"], failed["id"])).fetchone() is None


def test_configured_red_flags_only_inspect_elder_turns(client, answered, monkeypatch, tmp_path):
    (tmp_path / "backend").mkdir()
    (tmp_path / "backend" / "red_flag_terms.json").write_text(
        json.dumps({"terms": [
            {"category": "back_pain", "phrase": "ปวดหลัง"},
            {"category": "fall", "phrase": "ล้ม"},
        ]}),
        encoding="utf-8",
    )
    monkeypatch.setattr(signals, "ROOT", tmp_path)
    answered["transcript"][0]["text"] = "ล้มไหมคะ"
    assert client.post("/api/calls", json=answered).status_code == 200

    with closing(store.connect()) as db:
        flags = db.execute("SELECT red_flags_json FROM calls WHERE id=?", (answered["id"],)).fetchone()[0]
        assert json.loads(flags) == [{"category": "back_pain", "phrase": "ปวดหลัง", "severity": "urgent"}]

    alerts = client.get("/api/elders/somsri").json()["alerts"]
    assert any(alert["kind"] == "back_pain" and alert["severity"] == "urgent" for alert in alerts)
    assert not any(alert["kind"] == "fall" for alert in alerts)


def test_rejects_invalid_payloads_without_writing_a_call(client, answered):
    assert client.post("/api/calls", json={**answered, "status": "no_answer"}).status_code == 422
    assert client.post("/api/calls", json={**answered, "startedAt": "2026-11-28"}).status_code == 422
    del answered["extraction"]["mood"]["evidence"]
    assert client.post("/api/calls", json=answered).status_code == 422
    with closing(store.connect()) as db:
        assert db.execute("SELECT 1 FROM calls WHERE id=?", (answered["id"],)).fetchone() is None
