"""SQLite storage and deterministic demo data for Doo."""

from __future__ import annotations

import json
import os
import sqlite3
import uuid
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import Any


ROOT = Path(__file__).resolve().parents[1]
DB_PATH = Path(os.environ.get("DOO_DB_PATH", ROOT / "backend" / "doo.db"))


def connect() -> sqlite3.Connection:
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    db = sqlite3.connect(DB_PATH)
    db.row_factory = sqlite3.Row
    db.execute("PRAGMA foreign_keys = ON")
    return db


def init_db(db: sqlite3.Connection | None = None) -> None:
    own = db is None
    db = db or connect()
    db.executescript("""
    CREATE TABLE IF NOT EXISTS elders (
      id TEXT PRIMARY KEY, name_th TEXT NOT NULL, nickname_th TEXT NOT NULL,
      age INTEGER NOT NULL, sex TEXT NOT NULL, province TEXT NOT NULL,
      district TEXT NOT NULL, subdistrict TEXT NOT NULL, phone TEXT NOT NULL,
      lives_alone INTEGER NOT NULL, mode TEXT NOT NULL, checkin_time TEXT NOT NULL,
      interests_json TEXT NOT NULL DEFAULT '[]', consent_recorded_at TEXT,
      opted_out INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS caregivers (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, role TEXT NOT NULL,
      phone TEXT NOT NULL, area TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS assignments (
      caregiver_id TEXT NOT NULL REFERENCES caregivers(id),
      elder_id TEXT NOT NULL REFERENCES elders(id), PRIMARY KEY(caregiver_id, elder_id)
    );
    CREATE TABLE IF NOT EXISTS family_contacts (
      id TEXT PRIMARY KEY, elder_id TEXT NOT NULL REFERENCES elders(id),
      name TEXT NOT NULL, relation TEXT NOT NULL, channel TEXT NOT NULL,
      handle TEXT NOT NULL, digest_consent INTEGER NOT NULL,
      daily_digest_consent INTEGER NOT NULL DEFAULT 0,
      dashboard_access INTEGER NOT NULL, summary_access INTEGER NOT NULL,
      medication_access INTEGER NOT NULL, mood_access INTEGER NOT NULL,
      flags_access INTEGER NOT NULL, transcript_access INTEGER NOT NULL,
      consent_updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS medications (
      id TEXT PRIMARY KEY, elder_id TEXT NOT NULL REFERENCES elders(id),
      name TEXT NOT NULL, dose_text TEXT NOT NULL, times_json TEXT NOT NULL,
      with_food INTEGER NOT NULL, pill_description_th TEXT NOT NULL,
      pills_remaining INTEGER NOT NULL, prescribed_by TEXT NOT NULL, active INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS calls (
      id TEXT PRIMARY KEY, elder_id TEXT NOT NULL REFERENCES elders(id),
      started_at TEXT NOT NULL, demo_day TEXT, answered INTEGER NOT NULL,
      mode TEXT NOT NULL, transcript_th TEXT NOT NULL, summary_th TEXT NOT NULL,
      summary_en TEXT NOT NULL, warm_detail TEXT NOT NULL,
      red_flags_json TEXT NOT NULL DEFAULT '[]', extraction_json TEXT NOT NULL DEFAULT '{}'
    );
    CREATE UNIQUE INDEX IF NOT EXISTS one_demo_call_per_elder_day
      ON calls(elder_id, demo_day) WHERE demo_day IS NOT NULL;
    CREATE TABLE IF NOT EXISTS mood_points (
      call_id TEXT PRIMARY KEY REFERENCES calls(id), elder_id TEXT NOT NULL REFERENCES elders(id),
      ts TEXT NOT NULL, concern_score REAL, status TEXT NOT NULL,
      top_emotion TEXT NOT NULL, flags_json TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS dose_events (
      id TEXT PRIMARY KEY, medication_id TEXT NOT NULL REFERENCES medications(id),
      scheduled_at TEXT NOT NULL, status TEXT NOT NULL, source TEXT NOT NULL,
      call_id TEXT REFERENCES calls(id)
    );
    CREATE TABLE IF NOT EXISTS alerts (
      id TEXT PRIMARY KEY, elder_id TEXT NOT NULL REFERENCES elders(id),
      kind TEXT NOT NULL, severity TEXT NOT NULL, reason TEXT NOT NULL,
      created_at TEXT NOT NULL, resolved_at TEXT, resolved_by TEXT
    );
    CREATE TABLE IF NOT EXISTS human_contacts (
      id TEXT PRIMARY KEY, elder_id TEXT NOT NULL REFERENCES elders(id),
      contacted_at TEXT NOT NULL, caregiver_id TEXT
    );
    """)
    family_columns = {row["name"] for row in db.execute("PRAGMA table_info(family_contacts)")}
    if "daily_digest_consent" not in family_columns:
        db.execute("ALTER TABLE family_contacts ADD COLUMN daily_digest_consent INTEGER NOT NULL DEFAULT 0")
    db.commit()
    if own:
        db.close()


def _id(prefix: str) -> str:
    return f"{prefix}_{uuid.uuid4().hex[:10]}"


def seed_demo(reset: bool = True) -> None:
    """Create an eight-person, repeatable family story from local engine output."""
    db = connect()
    init_db(db)
    if reset:
        for table in ("human_contacts", "dose_events", "mood_points", "calls", "alerts",
                      "medications", "family_contacts", "assignments", "caregivers", "elders"):
            db.execute(f"DELETE FROM {table}")
    today = date.today()
    now = datetime.now(timezone.utc).isoformat()
    elders = [
      ("somsri", "ยายสมศรี", "สมศรี", 78, "F", "ขอนแก่น", "เมืองขอนแก่น", "ในเมือง", "family_remote", 1),
      ("boonmee", "ตาบุญมี", "บุญมี", 81, "M", "เชียงใหม่", "เมืองเชียงใหม่", "สุเทพ", "caretaker", 0),
      ("lamduan", "ป้าลำดวน", "ลำดวน", 75, "F", "สงขลา", "หาดใหญ่", "คอหงส์", "family_remote", 0),
      ("somchai", "ลุงสมชาย", "สมชาย", 73, "M", "นครราชสีมา", "เมืองนครราชสีมา", "ในเมือง", "caretaker", 1),
      ("mali", "ยายมะลิ", "มะลิ", 80, "F", "ขอนแก่น", "บ้านไผ่", "บ้านไผ่", "family_remote", 1),
      ("pranee", "ป้าปราณี", "ปราณี", 69, "F", "เชียงใหม่", "สันทราย", "หนองจ๊อม", "caretaker", 0),
      ("chai", "ตาชัย", "ชัย", 76, "M", "สงขลา", "เมืองสงขลา", "บ่อยาง", "caretaker", 1),
      ("duang", "ยายดวง", "ดวง", 83, "F", "นครราชสีมา", "ปากช่อง", "ปากช่อง", "caretaker", 1),
    ]
    caregivers = [("volunteer_khonkaen", "อสม. สุรีย์", "volunteer", "0800000001", "ขอนแก่น"),
                  ("manager_chiangmai", "คุณอรุณ", "care_manager", "0800000002", "เชียงใหม่")]
    db.executemany("INSERT INTO caregivers VALUES(?,?,?,?,?)", caregivers)
    for row in elders:
        eid, name, nick, age, sex, prov, district, subdist, mode, alone = row
        db.execute("""INSERT INTO elders
          (id,name_th,nickname_th,age,sex,province,district,subdistrict,phone,lives_alone,mode,
           checkin_time,interests_json,consent_recorded_at,opted_out,created_at)
          VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
          (eid,name,nick,age,sex,prov,district,subdist,"08X-XXX-XX"+str(len(eid)),alone,mode,
           "09:00",json.dumps(["หลาน", "สวน", "ละครไทย"],ensure_ascii=False),now,0,now))
        caregiver = "volunteer_khonkaen" if prov == "ขอนแก่น" else "manager_chiangmai" if prov == "เชียงใหม่" else "volunteer_khonkaen"
        db.execute("INSERT INTO assignments VALUES(?,?)", (caregiver,eid))

    # The elder's daughter has full family-dashboard permissions; other relatives have narrower access.
    for contact in [
      ("daughter_somsri", "somsri", "นิดา", "daughter", "line", "@nida.demo", 1,1,1,1,1,1,1,0),
      ("son_somsri", "somsri", "สมชาย", "son", "line", "@somchai.demo", 0,0,1,1,0,1,1,0),
      ("daughter_lamduan", "lamduan", "วราภรณ์", "daughter", "line", "@wora.demo", 1,1,1,1,1,1,1,1),
      ("son_mali", "mali", "เอกชัย", "son", "line", "@ake.demo", 1,0,1,1,1,1,1,0),
    ]:
        cid,eid,name,relation,channel,handle,digest,daily,dash,summary,meds,mood,flags,transcript=contact
        db.execute("""INSERT INTO family_contacts
          (id,elder_id,name,relation,channel,handle,digest_consent,daily_digest_consent,
           dashboard_access,summary_access,medication_access,mood_access,flags_access,transcript_access,consent_updated_at)
          VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
          (cid,eid,name,relation,channel,handle,digest,daily,dash,summary,meds,mood,flags,transcript,now))

    meds_by_elder = {
      "somsri": [("amlodipine", "Amlodipine", "1 เม็ด หลังอาหารเย็น", ["18:00"], 7), ("metformin", "Metformin", "1 เม็ด หลังอาหารเช้า", ["08:00"], 23)],
      "boonmee": [("losartan", "Losartan", "1 เม็ด ตอนเช้า", ["08:00"], 32)],
      "lamduan": [("vitamin", "Vitamin D", "ตามที่แพทย์สั่ง", ["09:00"], 20)],
      "somchai": [("aspirin", "Aspirin", "1 เม็ด หลังอาหารเช้า", ["08:00"], 4)],
      "mali": [("amlodipine2", "Amlodipine", "1 เม็ด ตอนเย็น", ["18:00"], 18)],
      "pranee": [("metformin2", "Metformin", "1 เม็ด หลังอาหารเช้า", ["08:00"], 26)],
      "chai": [("losartan2", "Losartan", "1 เม็ด ตอนเช้า", ["08:00"], 40)],
      "duang": [("calcium", "Calcium", "1 เม็ด หลังอาหาร", ["12:00"], 21)],
    }
    for eid, meds in meds_by_elder.items():
        for mid,name,dose,times,pills in meds:
            db.execute("INSERT INTO medications VALUES(?,?,?,?,?,?,?,?,?,?)",
              (mid,eid,name,dose,json.dumps(times),1,"เม็ดสีขาว",pills,"คลินิกชุมชน",1))

    # Reuse the engine's precomputed 10-day demo timeline; extend it deterministically to 14 days.
    timeline_path = ROOT / "engine" / "results" / "demo_timeline.json"
    timeline = json.loads(timeline_path.read_text())["timeline"] if timeline_path.exists() else []
    for eid,name,*_ in elders:
        for offset in range(14, 0, -1):
            day = today - timedelta(days=offset)
            idx = 14 - offset
            source = timeline[min(idx % max(len(timeline), 1), max(len(timeline)-1, 0))] if timeline else {}
            concern = source.get("concern_score")
            status = source.get("status", "stable")
            emotion = source.get("model_top", "neutral")
            if eid == "somsri" and offset <= 3:
                concern, status, emotion = (0.55 + (3-offset)*0.12), "watch", "sadness"
            elif eid == "somchai" and offset <= 4:
                concern, status, emotion = 0.15, "stable", "neutral"
            else:
                concern = None if concern is None else round(float(concern) * (0.25 if eid != "lamduan" else 0.4), 3)
                status = "stable" if status == "alert" else status
            call_id = f"seed_{eid}_{day.isoformat()}"
            summary = "คุยเรื่องสวนและหลาน ๆ วันนี้อารมณ์คงที่" if status == "stable" else "วันนี้ฟังดูเหนื่อยและเศร้ากว่าปกติ"
            db.execute("INSERT INTO calls VALUES(?,?,?,?,?,?,?,?,?,?,?,?)",
              (call_id,eid,datetime.combine(day,datetime.min.time(),timezone.utc).isoformat(),day.isoformat(),1,
               "mock","ผู้ช่วย: วันนี้รู้สึกอย่างไรบ้างคะ\nผู้สูงอายุ: วันนี้คิดถึงหลานค่ะ",summary,
               "Talked about family and the garden. Mood seems steady." if status=="stable" else "She sounded more tired than usual and missed a dose.",
               "เล่าเรื่องหลานที่ชอบเล่นฟุตบอล",json.dumps([]),json.dumps({})))
            flags = ["sadness trend"] if status == "watch" else []
            db.execute("INSERT INTO mood_points VALUES(?,?,?,?,?,?,?)",
              (call_id,eid,day.isoformat(),concern,status,emotion,json.dumps(flags)))
            for mid,*rest in meds_by_elder[eid]:
                times = rest[2]
                status_dose = "missed" if eid == "somsri" and mid == "amlodipine" and offset in (1,2,3) else "taken"
                db.execute("INSERT INTO dose_events VALUES(?,?,?,?,?,?)",
                  (_id("dose"),mid,f"{day.isoformat()}T{times[0]}:00",status_dose,
                   "call_self_report",call_id))
    # Seed the priority story: a fall, a missed-call streak, refill due, and open urgent item.
    db.execute("INSERT INTO alerts VALUES(?,?,?,?,?,?,NULL,NULL)",
      ("fall_alert","somchai","fall","watch","Fall reported this week",(today-timedelta(days=2)).isoformat()))
    db.execute("INSERT INTO alerts VALUES(?,?,?,?,?,?,NULL,NULL)",
      ("missed_call_alert","duang","missed_call_streak","watch","Three missed calls in a row",(today-timedelta(days=1)).isoformat()))
    db.execute("INSERT INTO alerts VALUES(?,?,?,?,?,?,NULL,NULL)",
      ("refill_alert","somchai","refill","watch","Aspirin refill due in 4 days",now))
    for offset in (1, 2, 3):
        missed_day = (today - timedelta(days=offset)).isoformat()
        db.execute("UPDATE calls SET answered=0, summary_en='No answer on scheduled check-in', warm_detail='No conversation recorded' WHERE elder_id='duang' AND demo_day=?", (missed_day,))
    db.commit()
    db.close()


def json_load(value: str | None, default: Any = None) -> Any:
    if value is None:
        return default
    try:
        return json.loads(value)
    except (TypeError, json.JSONDecodeError):
        return default

