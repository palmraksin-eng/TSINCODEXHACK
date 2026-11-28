"""Single source of truth for deterministic risk rules and dashboard reasons."""

from __future__ import annotations

import json
from dataclasses import dataclass, field
from datetime import date, timedelta
from pathlib import Path
from typing import Any, Iterable


ROOT = Path(__file__).resolve().parents[1]
WEIGHTS = {
    "urgent": 100,
    "engine_alert": 40,
    "engine_watch": 15,
    "missed_call_streak": 30,
    "missed_dose": 8,
    "screening_follow_up": 20,
    "pending_referral": 15,
    "days_since_human_contact": 2,
    "low_mood_with_missed_dose": 15,
    "open_watch_alert": 20,
}


@dataclass(frozen=True)
class RedFlag:
    category: str
    phrase: str
    severity: str = "urgent"


@dataclass(frozen=True)
class Reason:
    code: str
    caretaker: str
    family: str
    score: int

    def for_view(self, view: str) -> str:
        return self.family if view == "family" else self.caretaker


@dataclass
class Signals:
    elder_id: str
    score: int = 0
    state: str = "stable"
    reasons: list[Reason] = field(default_factory=list)
    open_alerts: list[dict[str, Any]] = field(default_factory=list)
    red_flags: list[RedFlag] = field(default_factory=list)
    low_mood_days: int = 0
    missed_doses_3d: int = 0
    missed_call_streak: int = 0
    generated_flags: list[dict[str, Any]] = field(default_factory=list)

    def reason_texts(self, view: str = "caretaker", limit: int = 3) -> list[str]:
        reasons = self.reasons
        contact_reason = next((reason for reason in reasons if reason.code == "human_contact"), None)
        other_reasons = [reason for reason in reasons if reason.code != "human_contact"]
        days_without_contact = contact_reason.score // WEIGHTS["days_since_human_contact"] if contact_reason else 0
        if contact_reason and other_reasons and days_without_contact < 7:
            reasons = other_reasons
        return [reason.for_view(view) for reason in reasons[:limit]]

    def as_dict(self, view: str = "caretaker") -> dict[str, Any]:
        stored_flags = []
        for flag in self.open_alerts:
            item = dict(flag)
            if view == "family":
                item["reason"] = {
                    "urgent": "Something needs attention for your parent right away.",
                    "fall": "A recent fall was reported. Please check in with your parent.",
                    "refill": "A medicine refill may be due soon.",
                    "missed_call_streak": "We have not reached your parent on recent calls.",
                }.get(item.get("kind"),
                      "Something needs attention for your parent right away." if item.get("severity") == "urgent"
                      else "There is something your family may want to check on.")
            stored_flags.append(item)
        generated = []
        for flag in self.generated_flags:
            item = dict(flag)
            item["reason"] = item["family_reason"] if view == "family" else item["caretaker_reason"]
            generated.append(item)
        value = {
            "elder_id": self.elder_id,
            "state": self.state,
            "reasons": self.reason_texts(view),
            "reason_codes": [reason.code for reason in self.reasons],
            "open_alerts": stored_flags if view == "family" else self.open_alerts,
            "flags": stored_flags + generated,
            "low_mood_days": self.low_mood_days,
            "missed_doses_3d": self.missed_doses_3d,
            "missed_call_streak": self.missed_call_streak,
        }
        if view == "caretaker":
            value["score"] = self.score
        return value


def red_flags(text: str, terms: Iterable[dict[str, str]] | None = None) -> list[RedFlag]:
    """Match only explicitly configured phrases; no model judgment or inferred terms."""
    if terms is None:
        path = ROOT / "backend" / "red_flag_terms.json"
        try:
            terms = json.loads(path.read_text(encoding="utf-8")).get("terms", [])
        except (OSError, json.JSONDecodeError):
            terms = []
    haystack = " ".join(text.casefold().split())
    matches: list[RedFlag] = []
    for term in terms:
        phrase = " ".join(str(term.get("phrase", "")).casefold().split())
        if phrase and phrase in haystack:
            flag = RedFlag(str(term.get("category", "medical")), str(term["phrase"]))
            if flag not in matches:
                matches.append(flag)
    return matches


def priority(inputs: dict[str, Any]) -> Signals:
    """Build a ranked, explainable signal bundle from one elder's stored inputs."""
    elder_id = str(inputs["elder_id"])
    reasons: list[Reason] = []
    generated_flags: list[dict[str, Any]] = []
    score = 0
    alerts = [a for a in inputs.get("open_alerts", []) if not a.get("resolved_at")]
    urgent = [a for a in alerts if a.get("severity") == "urgent"]
    if urgent:
        reason = str(urgent[0].get("reason", "Urgent alert needs a human check"))
        reasons.append(Reason("urgent_alert", reason, "Something needs attention for your parent right away", WEIGHTS["urgent"]))
        score += WEIGHTS["urgent"]
    watch = [a for a in alerts if a.get("severity") == "watch"]
    for item in watch:
        reason = str(item.get("reason", "An open care flag needs follow-up"))
        code = {"fall": "fall_reported", "refill": "refill_due"}.get(item.get("kind"), "open_watch_alert")
        reasons.append(Reason(code, reason,
                              "There is something the family may want to check on", WEIGHTS["open_watch_alert"]))
        score += WEIGHTS["open_watch_alert"]

    engine_status = inputs.get("engine_status", "stable")
    if engine_status in ("alert", "watch"):
        points = WEIGHTS["engine_alert"] if engine_status == "alert" else WEIGHTS["engine_watch"]
        c_text = "Mood trend needs attention" if engine_status == "alert" else "Mood trend is worth checking"
        f_text = "Your parent has sounded more low than usual" if engine_status == "alert" else "Your parent may appreciate a check-in"
        reasons.append(Reason("mood_trend", c_text, f_text, points))
        score += points

    missed_streak = int(inputs.get("missed_call_streak", 0))
    if missed_streak >= 3:
        reasons.append(Reason("missed_calls", f"No answer on {missed_streak} calls in a row",
                              f"We haven't reached your parent in {missed_streak} days", WEIGHTS["missed_call_streak"]))
        score += WEIGHTS["missed_call_streak"]

    missed_doses = max(0, int(inputs.get("missed_doses_3d", 0)))
    dose_points = min(missed_doses, 4) * WEIGHTS["missed_dose"]
    if missed_doses:
        n = missed_doses
        reasons.append(Reason("missed_doses", f"{n} missed dose{'s' if n != 1 else ''} in the last 3 days",
                              f"Your parent missed {n} scheduled medicine dose{'s' if n != 1 else ''} recently", dose_points))
        score += dose_points

    low_mood_days = max(0, int(inputs.get("low_mood_days", 0)))
    if low_mood_days >= 3 and missed_doses > 0:
        points = WEIGHTS["low_mood_with_missed_dose"]
        reasons.append(Reason("low_mood_and_missed_dose",
                              "Low mood for 3 days with a missed dose; check in today",
                              "Your parent has seemed low for several days and missed medicine; a kind check-in may help",
                              points))
        score += points
        generated_flags.append({
            "kind": "low_mood_missed_dose", "severity": "watch",
            "caretaker_reason": "Low mood for 3 days with a missed dose; check in today",
            "family_reason": "Your parent has seemed low for several days and missed medicine; a kind check-in may help",
            "created_at": date.today().isoformat(), "derived": True,
        })

    if inputs.get("screening_follow_up"):
        points = WEIGHTS["screening_follow_up"]
        reasons.append(Reason("screening_follow_up", "Screening follow-up is due",
                              "A follow-up check may help your parent", points))
        score += points
    if inputs.get("pending_referral"):
        points = WEIGHTS["pending_referral"]
        reasons.append(Reason("pending_referral", "Referral draft needs review",
                              "A request for extra support is waiting for review", points))
        score += points
    days = min(max(0, int(inputs.get("days_since_human_contact", 0))), 10)
    if days:
        points = days * WEIGHTS["days_since_human_contact"]
        reasons.append(Reason("human_contact", f"No human contact recorded for {days} days",
                              f"It has been {days} days since someone in the care team checked in", points))
        score += points

    refill_days = inputs.get("refill_days_remaining")
    if refill_days is not None and int(refill_days) <= 7 and not any(r.code == "refill_due" for r in reasons):
        reasons.append(Reason("refill_due", f"Medicine supply may run low in {max(0, int(refill_days))} days",
                              "A medicine refill may be due soon", 0))

    reasons.sort(key=lambda r: (-r.score, r.code))
    state = "needs_attention" if urgent else "worth_a_call" if score >= 15 else "doing_well"
    return Signals(elder_id, score, state, reasons, alerts, [], low_mood_days, missed_doses,
                   missed_streak, generated_flags)


def elder_signals(elder_id: str, db: Any | None = None) -> Signals:
    """Read persisted inputs and compute the same signals used by both dashboards."""
    if db is None:
        from backend.db import connect
        db = connect()
        close = True
    else:
        close = False
    try:
        elder = db.execute("SELECT id FROM elders WHERE id=?", (elder_id,)).fetchone()
        if not elder:
            raise KeyError(elder_id)
        alerts = [dict(row) for row in db.execute(
            "SELECT * FROM alerts WHERE elder_id=? AND resolved_at IS NULL ORDER BY created_at DESC", (elder_id,))]
        moods = list(db.execute("SELECT * FROM mood_points WHERE elder_id=? ORDER BY ts DESC", (elder_id,)))
        latest = moods[0] if moods else None
        low_days = 0
        seen_dates: set[str] = set()
        for mood in moods:
            day = str(mood["ts"])[:10]
            if day in seen_dates:
                continue
            seen_dates.add(day)
            if mood["top_emotion"] == "sadness" or mood["status"] in ("watch", "alert"):
                low_days += 1
            else:
                break
        three_days_ago = (date.today() - timedelta(days=3)).isoformat()
        missed_doses = db.execute("""SELECT COUNT(*) n FROM dose_events d
          JOIN medications m ON m.id=d.medication_id
          WHERE m.elder_id=? AND d.status='missed' AND substr(d.scheduled_at,1,10)>=?""",
          (elder_id, three_days_ago)).fetchone()["n"]
        call_rows = list(db.execute("SELECT answered FROM calls WHERE elder_id=? ORDER BY started_at DESC", (elder_id,)))
        streak = 0
        for call in call_rows:
            if call["answered"]:
                break
            streak += 1
        last_contact = db.execute("SELECT MAX(contacted_at) ts FROM human_contacts WHERE elder_id=?", (elder_id,)).fetchone()["ts"]
        days_since = (date.today() - date.fromisoformat(str(last_contact)[:10])).days if last_contact else 5
        refill_days_values = []
        for med in db.execute("SELECT pills_remaining,times_json FROM medications WHERE elder_id=? AND active=1", (elder_id,)):
            doses_per_day = max(1, len(json.loads(med["times_json"] or "[]")))
            refill_days_values.append((max(0, int(med["pills_remaining"])) + doses_per_day - 1) // doses_per_day)
        refill_days = min(refill_days_values) if refill_days_values else None
        followup = db.execute("SELECT 1 FROM alerts WHERE elder_id=? AND kind='screening_follow_up' AND resolved_at IS NULL LIMIT 1", (elder_id,)).fetchone()
        return priority({
            "elder_id": elder_id, "open_alerts": alerts,
            "engine_status": latest["status"] if latest else "stable",
            "missed_call_streak": streak, "missed_doses_3d": missed_doses,
            "low_mood_days": low_days, "screening_follow_up": bool(followup),
            "pending_referral": False, "days_since_human_contact": days_since,
            "refill_days_remaining": refill_days,
        })
    finally:
        if close:
            db.close()
