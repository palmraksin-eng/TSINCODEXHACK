"""HTTP boundary for dashboards, consent, and deterministic demo actions."""

from __future__ import annotations

import json
import uuid
from datetime import date, datetime, timezone
from typing import Any, Literal

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel

from backend.care_plan import todays_plan as build_todays_plan
from backend.config import triage_tier
from backend.db import connect, json_load
from backend.signals import elder_signals


router = APIRouter(prefix="/api")


def _medication_summary(db: Any, row: Any) -> dict[str, Any]:
    times = json_load(row["times_json"], [])
    today = date.today()
    stats: dict[str, int] = {}
    for days in (7, 30):
        since = date.fromordinal(today.toordinal() - days + 1).isoformat()
        counts = db.execute("""SELECT COUNT(*) scheduled,SUM(CASE WHEN status='taken' THEN 1 ELSE 0 END) taken
          FROM dose_events WHERE medication_id=? AND scheduled_at>=?""", (row["id"], since)).fetchone()
        stats[f"adherence_{days}d"] = round(100 * (counts["taken"] or 0) / max(counts["scheduled"], 1))
    return {"id": row["id"], "name": row["name"], "dose_text": row["dose_text"], "times": times,
            "pills_remaining": row["pills_remaining"],
            "refill_days_remaining": round(row["pills_remaining"] / max(len(times), 1)), **stats}


class ConsentUpdate(BaseModel):
    elder_id: str
    contact_id: str
    dashboard_access: bool = True
    summary_access: bool = False
    medication_access: bool = False
    mood_access: bool = False
    flags_access: bool = False
    transcript_access: bool = False
    digest_consent: bool = False
    daily_digest_consent: bool = False


class DoseEventUpdate(BaseModel):
    status: Literal["taken", "missed", "unknown"]


class ContactUpdate(BaseModel):
    contacted_today: bool


def _family_contact(db: Any, elder_id: str, contact_id: str) -> Any:
    elder = db.execute("SELECT * FROM elders WHERE id=?", (elder_id,)).fetchone()
    contact = db.execute("SELECT * FROM family_contacts WHERE id=? AND elder_id=?", (contact_id, elder_id)).fetchone()
    if elder is None or contact is None:
        raise HTTPException(404, "Family record not found")
    if elder["opted_out"] or not elder["consent_recorded_at"] or not contact["dashboard_access"]:
        raise HTTPException(403, "Family dashboard access is not enabled")
    return elder, contact


@router.get("/demo/family-contacts/{elder_id}")
def demo_family_contacts(elder_id: str) -> list[dict[str, Any]]:
    """Demo-only selector; never exposes phone handles or health records."""
    db = connect()
    try:
        rows = db.execute("""SELECT id,name,relation,dashboard_access,summary_access,
          medication_access,mood_access,flags_access,transcript_access,digest_consent,daily_digest_consent
          FROM family_contacts WHERE elder_id=? ORDER BY name""", (elder_id,)).fetchall()
        if not rows:
            raise HTTPException(404, "No demo family contacts")
        return [dict(row) for row in rows]
    finally:
        db.close()


@router.get("/triage")
def triage() -> list[dict[str, Any]]:
    db = connect()
    try:
        rows = db.execute("SELECT * FROM elders WHERE opted_out=0").fetchall()
        result = []
        today = date.today().isoformat()
        for elder in rows:
            signals = elder_signals(elder["id"], db)
            contacted_today = db.execute(
                "SELECT 1 FROM human_contacts WHERE elder_id=? AND substr(contacted_at,1,10)=? LIMIT 1",
                (elder["id"], today),
            ).fetchone() is not None
            result.append({
                "elder": {"id": elder["id"], "name_th": elder["name_th"], "nickname_th": elder["nickname_th"],
                          "age": elder["age"], "province": elder["province"], "mode": elder["mode"]},
                "contacted_today": contacted_today,
                "tier": triage_tier(signals.score),
                **signals.as_dict("caretaker"),
            })
        return sorted(result, key=lambda row: (-row["score"], row["elder"]["id"]))
    finally:
        db.close()


@router.get("/todays-plan")
def get_todays_plan() -> list[dict[str, Any]]:
    """Return action-first cards using deterministic signal templates."""
    db = connect()
    try:
        return build_todays_plan(db)
    finally:
        db.close()


@router.get("/elders/{elder_id}")
def elder_detail(elder_id: str) -> dict[str, Any]:
    db = connect()
    try:
        elder = db.execute("SELECT * FROM elders WHERE id=?", (elder_id,)).fetchone()
        if elder is None:
            raise HTTPException(404, "Elder not found")
        meds = [dict(row) for row in db.execute("SELECT * FROM medications WHERE elder_id=? AND active=1", (elder_id,))]
        for med in meds:
            med.update(_medication_summary(db, med))
            med["times"] = json_load(med.pop("times_json"), [])
        calls = [dict(row) for row in db.execute("SELECT * FROM calls WHERE elder_id=? ORDER BY started_at DESC LIMIT 30", (elder_id,))]
        for call in calls:
            call["red_flags"] = json_load(call.pop("red_flags_json"), [])
            call.pop("extraction_json", None)
        moods = [dict(row) for row in db.execute("SELECT * FROM mood_points WHERE elder_id=? ORDER BY ts", (elder_id,))]
        for mood in moods:
            mood["flags"] = json_load(mood.pop("flags_json"), [])
        events = [dict(row) for row in db.execute("""SELECT d.*,m.name medication_name FROM dose_events d
          JOIN medications m ON m.id=d.medication_id WHERE m.elder_id=? ORDER BY scheduled_at DESC LIMIT 60""", (elder_id,))]
        alerts = [dict(row) for row in db.execute("SELECT * FROM alerts WHERE elder_id=? ORDER BY created_at DESC", (elder_id,))]
        signals = elder_signals(elder_id, db).as_dict("caretaker")
        alerts.extend(flag for flag in signals["flags"] if flag.get("derived"))
        return {"elder": dict(elder), "medications": meds, "calls": calls, "mood_points": moods,
                "dose_events": events, "alerts": alerts, "signals": signals}
    finally:
        db.close()


@router.get("/family/{elder_id}")
def family_dashboard(elder_id: str, contact_id: str = Query(...)) -> dict[str, Any]:
    db = connect()
    try:
        elder, contact = _family_contact(db, elder_id, contact_id)
        permissions = {key: bool(contact[key]) for key in (
            "summary_access", "medication_access", "mood_access", "flags_access",
            "transcript_access", "digest_consent", "daily_digest_consent")}
        result: dict[str, Any] = {
            "elder": {"id": elder["id"], "name_th": elder["name_th"], "nickname_th": elder["nickname_th"],
                      "sex": elder["sex"], "province": elder["province"], "checkin_time": elder["checkin_time"],
                      "interests": json_load(elder["interests_json"], [])},
            "contact": {"id": contact["id"], "name": contact["name"], "relation": contact["relation"]},
            "permissions": permissions,
        }
        if contact["summary_access"]:
            summary = db.execute("SELECT * FROM calls WHERE elder_id=? AND answered=1 ORDER BY started_at DESC LIMIT 1", (elder_id,)).fetchone()
            result["summary"] = None if summary is None else {
                "summary_th": summary["summary_th"], "summary_en": summary["summary_en"],
                "warm_detail": summary["warm_detail"], "started_at": summary["started_at"]}
        if contact["medication_access"]:
            meds = []
            for row in db.execute("SELECT * FROM medications WHERE elder_id=? AND active=1", (elder_id,)):
                meds.append({**_medication_summary(db, row),
                             "events": [dict(event) for event in db.execute(
                                 "SELECT scheduled_at,status,source FROM dose_events WHERE medication_id=? ORDER BY scheduled_at DESC LIMIT 120",
                                 (row["id"],))]})
            result["medications"] = meds
        if contact["mood_access"]:
            result["mood_points"] = [dict(row) for row in db.execute(
                "SELECT ts,concern_score,status FROM mood_points WHERE elder_id=? ORDER BY ts DESC LIMIT 14", (elder_id,))]
        if contact["flags_access"]:
            family_signals = elder_signals(elder_id, db).as_dict("family")
            result["flags"] = family_signals["flags"]
        if contact["mood_access"] and contact["medication_access"] and contact["flags_access"]:
            result["status"] = elder_signals(elder_id, db).as_dict("family")
        if contact["transcript_access"]:
            row = db.execute("SELECT transcript_th FROM calls WHERE elder_id=? ORDER BY started_at DESC LIMIT 1", (elder_id,)).fetchone()
            result["transcript"] = row["transcript_th"] if row else None
        if contact["digest_consent"] and elder["consent_recorded_at"]:
            result["digest"] = {"status": "preview", "message": "Weekly digest preview is based on recent calls."}
        if contact["daily_digest_consent"] and elder["consent_recorded_at"]:
            call = db.execute("SELECT * FROM calls WHERE elder_id=? AND answered=1 ORDER BY started_at DESC LIMIT 1", (elder_id,)).fetchone()
            day = (call["demo_day"] or call["started_at"][:10]) if call else date.today().isoformat()
            digest: dict[str, Any] = {"day": day}
            if contact["summary_access"]:
                digest["call_summary_th"] = call["summary_th"] if call else None
                digest["call_summary_en"] = call["summary_en"] if call else None
            if contact["medication_access"]:
                doses = db.execute("""SELECT COUNT(*) scheduled,
                    SUM(CASE WHEN status='taken' THEN 1 ELSE 0 END) taken,
                    SUM(CASE WHEN status='missed' THEN 1 ELSE 0 END) missed
                    FROM dose_events d JOIN medications m ON m.id=d.medication_id
                    WHERE m.elder_id=? AND substr(d.scheduled_at,1,10)=?""", (elder_id, day)).fetchone()
                digest["medication"] = {"scheduled": doses["scheduled"] or 0,
                    "taken": doses["taken"] or 0, "missed": doses["missed"] or 0}
            if contact["mood_access"]:
                mood = db.execute("SELECT status,concern_score FROM mood_points WHERE elder_id=? AND substr(ts,1,10)=? ORDER BY ts DESC LIMIT 1",
                                  (elder_id, day)).fetchone()
                digest["mood"] = None if mood is None else {"status": mood["status"], "concern_score": mood["concern_score"]}
            if contact["flags_access"]:
                current = elder_signals(elder_id, db).as_dict("family")["flags"]
                digest["flags"] = [flag for flag in current if str(flag.get("created_at", ""))[:10] == day]
            result["daily_digest"] = digest
        return result
    finally:
        db.close()


@router.patch("/demo/consent")
def update_demo_consent(payload: ConsentUpdate) -> dict[str, Any]:
    """Apply the elder's demo choice; each family read is still server-filtered."""
    db = connect()
    try:
        contact = db.execute("SELECT * FROM family_contacts WHERE id=? AND elder_id=?",
                             (payload.contact_id, payload.elder_id)).fetchone()
        elder = db.execute("SELECT id FROM elders WHERE id=?", (payload.elder_id,)).fetchone()
        if contact is None or elder is None:
            raise HTTPException(404, "Family record not found")
        now = datetime.now(timezone.utc).isoformat()
        shared = payload.dashboard_access
        db.execute("""UPDATE family_contacts SET dashboard_access=?,summary_access=?,medication_access=?,
          mood_access=?,flags_access=?,transcript_access=?,digest_consent=?,daily_digest_consent=?,consent_updated_at=? WHERE id=?""",
          (int(shared), int(payload.summary_access and shared), int(payload.medication_access and shared),
           int(payload.mood_access and shared), int(payload.flags_access and shared),
           int(payload.transcript_access and shared), int(payload.digest_consent and shared),
           int(payload.daily_digest_consent and shared), now, payload.contact_id))
        db.commit()
        return {"contact_id": payload.contact_id, "permissions": {
            "dashboard_access": shared,
            "summary_access": payload.summary_access and shared,
            "medication_access": payload.medication_access and shared,
            "mood_access": payload.mood_access and shared,
            "flags_access": payload.flags_access and shared,
            "transcript_access": payload.transcript_access and shared,
            "digest_consent": payload.digest_consent and shared,
            "daily_digest_consent": payload.daily_digest_consent and shared,
        }}
    finally:
        db.close()


@router.post("/demo/simulate-next-day")
def simulate_next_day(elder_id: str | None = None) -> dict[str, Any]:
    """Add one deterministic mock day; unique demo_day makes retries idempotent."""
    db = connect()
    try:
        elders = db.execute("SELECT * FROM elders WHERE opted_out=0" + (" AND id=?" if elder_id else ""),
                            (elder_id,) if elder_id else ()).fetchall()
        if not elders:
            raise HTTPException(404, "No eligible elders")
        day = date.today().isoformat()
        created: list[str] = []
        for elder in elders:
            existing = db.execute("SELECT id FROM calls WHERE elder_id=? AND demo_day=?", (elder["id"], day)).fetchone()
            if existing:
                continue
            call_id = f"sim_{elder['id']}_{day}"
            db.execute("INSERT INTO calls VALUES(?,?,?,?,?,?,?,?,?,?,?,?)", (
                call_id, elder["id"], datetime.now(timezone.utc).isoformat(), day, 1, "mock",
                "ผู้ช่วย: วันนี้รู้สึกอย่างไรบ้างคะ\nผู้สูงอายุ: วันนี้คิดถึงครอบครัวค่ะ",
                "คุยกันเรื่องครอบครัวและกิจวัตรประจำวัน", "Talked about family and today's routine.",
                "She enjoyed talking about her family.", "[]", "{}"))
            low_mood = elder["id"] == "somsri"
            db.execute("INSERT INTO mood_points VALUES(?,?,?,?,?,?,?)", (
                call_id, elder["id"], day, 0.86 if low_mood else 0.04,
                "watch" if low_mood else "stable", "sadness" if low_mood else "neutral",
                json.dumps(["sadness trend"] if low_mood else [])))
            for med in db.execute("SELECT id,times_json FROM medications WHERE elder_id=? AND active=1", (elder["id"],)):
                for at in json_load(med["times_json"], []):
                    status = "missed" if low_mood and med["id"] == "amlodipine" else "taken"
                    db.execute("INSERT INTO dose_events VALUES(?,?,?,?,?,?)", (
                        f"{call_id}_{med['id']}_{at}", med["id"], f"{day}T{at}:00", status,
                        "call_self_report", call_id))
            created.append(elder["id"])
        db.commit()
        return {"simulated_date": day, "created_for": created, "already_simulated": not created}
    finally:
        db.close()


@router.post("/elders/{elder_id}/contacted")
def mark_contacted(elder_id: str) -> dict[str, str | bool]:
    return set_contacted(elder_id, True)


@router.put("/elders/{elder_id}/contacted")
def update_contacted(elder_id: str, payload: ContactUpdate) -> dict[str, str | bool]:
    return set_contacted(elder_id, payload.contacted_today)


def set_contacted(elder_id: str, contacted_today: bool) -> dict[str, str | bool]:
    db = connect()
    try:
        if not db.execute("SELECT 1 FROM elders WHERE id=?", (elder_id,)).fetchone():
            raise HTTPException(404, "Elder not found")
        today = date.today().isoformat()
        if contacted_today:
            exists = db.execute(
                "SELECT 1 FROM human_contacts WHERE elder_id=? AND substr(contacted_at,1,10)=? LIMIT 1",
                (elder_id, today),
            ).fetchone()
            if exists is None:
                stamp = datetime.now(timezone.utc).isoformat()
                db.execute("INSERT INTO human_contacts VALUES(?,?,?,?)", (uuid.uuid4().hex, elder_id, stamp, None))
        else:
            db.execute("DELETE FROM human_contacts WHERE elder_id=? AND substr(contacted_at,1,10)=?", (elder_id, today))
        db.commit()
        return {"status": "recorded" if contacted_today else "cleared", "contacted_today": contacted_today}
    finally:
        db.close()


@router.patch("/elders/{elder_id}/dose-events/{event_id}")
def update_dose_event(elder_id: str, event_id: str, payload: DoseEventUpdate) -> dict[str, Any]:
    """Let the care team correct a synthetic/demo medication journal entry."""
    db = connect()
    try:
        event = db.execute("""SELECT d.id FROM dose_events d
          JOIN medications m ON m.id=d.medication_id
          WHERE d.id=? AND m.elder_id=?""", (event_id, elder_id)).fetchone()
        if event is None:
            raise HTTPException(404, "Medication log entry not found")
        db.execute("UPDATE dose_events SET status=?,source='care_team_edit' WHERE id=?",
                   (payload.status, event_id))
        db.commit()
        return {"id": event_id, "status": payload.status, "source": "care_team_edit"}
    finally:
        db.close()


@router.post("/alerts/{alert_id}/resolve")
def resolve_alert(alert_id: str) -> dict[str, str]:
    db = connect()
    try:
        cur = db.execute("UPDATE alerts SET resolved_at=?,resolved_by='demo-caregiver' WHERE id=? AND resolved_at IS NULL",
                         (datetime.now(timezone.utc).isoformat(), alert_id))
        if cur.rowcount == 0:
            raise HTTPException(404, "Open alert not found")
        db.commit()
        return {"status": "resolved"}
    finally:
        db.close()
