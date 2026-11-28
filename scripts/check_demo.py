"""Check voice-to-dashboard ingest without using the demo database or OpenAI.

Run from the repo with .venv/bin/python scripts/check_demo.py.
"""

from __future__ import annotations

import json
import os
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path
from tempfile import TemporaryDirectory

from fastapi.testclient import TestClient


ROOT = Path(__file__).resolve().parents[1]

CALL_FIXTURES = """
import { CallRecordSchema } from "@care/shared";
import { callRecords } from "@care/shared/fixtures";

const now = new Date(process.argv[2]);
const missedDose = callRecords[4];
const appointmentCall = callRecords[5];
const answeredAt = new Date(now.getTime() - 5 * 60 * 1000);
const tuesday = new Date(answeredAt);
tuesday.setUTCDate(tuesday.getUTCDate() + ((2 - tuesday.getUTCDay() + 7) % 7 || 7));
const backPain = "My lower back has been hurting today.";
const answered = CallRecordSchema.parse({
  ...missedDose,
  id: "demo-e2e-answered",
  startedAt: answeredAt.toISOString(),
  endedAt: new Date(answeredAt.getTime() + 45000).toISOString(),
  transcript: [
    ...missedDose.transcript,
    { speaker: "elder", text: backPain },
    ...appointmentCall.transcript.slice(-2),
  ].map((turn, index) => ({
    ...turn,
    itemId: "demo-e2e-turn-" + index,
    at: new Date(answeredAt.getTime() + index * 5000).toISOString(),
  })),
  extraction: {
    ...missedDose.extraction,
    summary: "Yai felt low and reported lower back pain. She missed Amlodipine, took Metformin, and mentioned a hospital visit next Tuesday.",
    issues: [{ description: "Lower back pain", evidence: backPain }],
    appointments: [{
      ...appointmentCall.extraction.appointments[0],
      dateIso: tuesday.toISOString().slice(0, 10),
    }],
  },
});
const unanswered = CallRecordSchema.parse({
  ...callRecords[6],
  id: "demo-e2e-no-answer",
  startedAt: new Date(now.getTime() - 30000).toISOString(),
  endedAt: now.toISOString(),
});
process.stdout.write(JSON.stringify({ answered, unanswered }));
"""


def request_json(client, method, path, **kwargs):
    response = client.request(method, path, **kwargs)
    response.raise_for_status()
    return response.json()


def check_demo(client, answered, unanswered):
    elder_id = "somsri"
    detail_path = f"/api/elders/{elder_id}"
    family_path = f"/api/family/{elder_id}?contact_id=daughter_somsri"

    ingested = request_json(client, "POST", "/api/calls", json=answered)
    assert ingested["status"] == "recorded" and ingested["elder_id"] == elder_id, ingested
    assert request_json(client, "POST", "/api/calls", json=unanswered)["status"] == "recorded"

    triage = request_json(client, "GET", "/api/triage")
    elder = next(row for row in triage if row["elder"]["id"] == elder_id)
    assert {"missed_doses", "mood_trend", "low_mood_and_missed_dose"} <= set(elder["reason_codes"]), elder

    family = request_json(client, "GET", family_path)
    assert family["summary"]["summary_en"] == answered["extraction"]["summary"]
    assert "medications" in family and "mood_points" in family and "flags" in family
    assert "transcript" not in family
    request_json(client, "PATCH", "/api/demo/consent", json={
        **family["permissions"],
        "elder_id": elder_id,
        "contact_id": "daughter_somsri",
        "dashboard_access": True,
        "medication_access": False,
    })
    restricted = request_json(client, "GET", family_path)
    assert "medications" not in restricted and "transcript" not in restricted
    assert {"summary", "mood_points", "flags"} <= restricted.keys()

    duplicate = request_json(client, "POST", "/api/calls", json=answered)
    assert duplicate["status"] == "already_recorded", duplicate
    detail = request_json(client, "GET", detail_path)
    voice_calls = [call for call in detail["calls"] if call["id"] == answered["id"]]
    assert len(voice_calls) == 1 and voice_calls[0]["answered"] == 1
    assert "lower back pain" in voice_calls[0]["summary_en"].casefold()
    assert "next Tuesday" in voice_calls[0]["summary_en"]
    missed = [call for call in detail["calls"] if call["id"] == unanswered["id"]]
    assert len(missed) == 1 and missed[0]["answered"] == 0
    assert missed[0]["transcript_th"] == ""

    doses = [event for event in detail["dose_events"] if event["call_id"] == answered["id"]]
    assert sorted((event["medication_name"], event["status"]) for event in doses) == [
        ("Amlodipine", "missed"),
        ("Metformin", "taken"),
    ]
    mood = [point for point in detail["mood_points"] if point["call_id"] == answered["id"]]
    assert len(mood) == 1 and mood[0]["concern_score"] == 0.75 and mood[0]["status"] == "watch"
    assert not any(event["call_id"] == unanswered["id"] for event in detail["dose_events"])
    assert not any(point["call_id"] == unanswered["id"] for point in detail["mood_points"])
    print("PASS: voice ingest, triage, elder detail, family consent, unanswered calls, and duplicate handling")


def main():
    now = datetime.now(timezone.utc).isoformat()
    fixtures = subprocess.run(
        ["node", "--import", "tsx", "--input-type=module", "-", now],
        input=CALL_FIXTURES,
        text=True,
        stdout=subprocess.PIPE,
        check=True,
        cwd=ROOT,
    )
    calls = json.loads(fixtures.stdout)

    with TemporaryDirectory(prefix="doo-demo-check-") as temp:
        os.environ["DOO_DB_PATH"] = str(Path(temp) / "demo.db")
        os.environ["DEMO_ELDER_ID"] = "somsri"
        sys.path[:0] = [str(ROOT), str(ROOT / "engine")]
        from backend.app import app
        from backend.db import seed_demo

        seed_demo()
        with TestClient(app) as client:
            check_demo(client, calls["answered"], calls["unanswered"])


if __name__ == "__main__":
    main()
