"""Validate voice CallRecords and store them in the dashboard's SQLite tables."""

from __future__ import annotations

import json
import logging
import os
import re
import sqlite3
from contextlib import closing
from dataclasses import asdict
from datetime import date, datetime
from typing import Annotated, Literal

from fastapi import APIRouter, HTTPException
from pydantic import AfterValidator, BaseModel, ConfigDict, Field, model_validator

from backend import signals
from backend.db import connect

router = APIRouter()
logger = logging.getLogger(__name__)
CallStatus = Literal["answered", "no_answer", "failed"]
MEDICATION_ALIASES = {"ยาความดัน": "amlodipine", "ยาเบาหวาน": "metformin"}
DOSE_STATUS = {"taken": "taken", "not_taken": "missed", "unclear": "unclear"}


def _timestamp(value: str) -> str:
    if not re.fullmatch(r"\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})", value):
        raise ValueError("expected an ISO timestamp with a timezone")
    datetime.fromisoformat(value.replace("Z", "+00:00"))
    return value


def _calendar_date(value: str) -> str:
    if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", value):
        raise ValueError("expected a calendar date in YYYY-MM-DD format")
    date.fromisoformat(value)
    return value


Timestamp = Annotated[str, AfterValidator(_timestamp)]
CalendarDate = Annotated[str, AfterValidator(_calendar_date)]


class RecordModel(BaseModel):
    model_config = ConfigDict(strict=True)


class ExtractionModel(RecordModel):
    model_config = ConfigDict(extra="forbid", strict=True)


class MedicationEntry(ExtractionModel):
    name: str
    status: Literal["taken", "not_taken", "unclear"]
    evidence: str | None

    @model_validator(mode="after")
    def require_evidence(self) -> MedicationEntry:
        if self.status != "unclear" and self.evidence is None:
            raise ValueError("taken and not_taken require evidence")
        return self


class Mood(ExtractionModel):
    score: Annotated[int, Field(ge=1, le=5)] | None
    reason: str
    evidence: str | None


class Issue(ExtractionModel):
    description: str
    evidence: str


class Appointment(ExtractionModel):
    what: str
    whenText: str
    dateIso: CalendarDate | None
    evidence: str


class CallExtraction(ExtractionModel):
    summary: str
    medication: list[MedicationEntry]
    mood: Mood
    issues: list[Issue]
    appointments: list[Appointment]


class TranscriptTurn(RecordModel):
    itemId: str
    speaker: Literal["ai", "elder"]
    text: str
    at: Timestamp


class CallRecord(RecordModel):
    id: str
    elderId: str
    startedAt: Timestamp
    endedAt: Timestamp | None
    status: CallStatus
    transcript: list[TranscriptTurn]
    extraction: CallExtraction | None

    @model_validator(mode="after")
    def check_answered_status(self) -> CallRecord:
        if self.status != "answered" and self.extraction is not None:
            raise ValueError("only answered calls can have an extraction")
        return self


class CallStatusEvent(RecordModel):
    callId: str
    elderId: str
    status: CallStatus
    at: Timestamp


def _demo_elder(db: sqlite3.Connection) -> str:
    configured = os.getenv("DEMO_ELDER_ID", "").strip()
    row = (
        db.execute("SELECT id FROM elders WHERE id=?", (configured,)).fetchone()
        if configured
        else db.execute("SELECT id FROM elders ORDER BY rowid LIMIT 1").fetchone()
    )
    if row is None:
        message = "DEMO_ELDER_ID does not name a seeded elder" if configured else "Run make seed before ingesting calls"
        raise HTTPException(404, message)
    return row["id"]


def _medication_name(name: str) -> str:
    normalized = name.strip().casefold()
    return MEDICATION_ALIASES.get(normalized, normalized)


def _store_extraction(db: sqlite3.Connection, record: CallRecord, elder_id: str, extraction: CallExtraction) -> None:
    medications = {
        _medication_name(row["name"]): row["id"]
        for row in db.execute("SELECT id,name FROM medications WHERE elder_id=? AND active=1", (elder_id,))
    }
    for entry in extraction.medication:
        medication_id = medications.get(_medication_name(entry.name))
        if medication_id is None:
            logger.warning("Skipping an unmatched medication in call %s: %s", record.id, entry.name)
            continue
        db.execute(
            """INSERT INTO dose_events(id,medication_id,scheduled_at,status,source,call_id)
               VALUES(?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING""",
            (f"{record.id}:dose:{medication_id}", medication_id, record.startedAt,
             DOSE_STATUS[entry.status], "call", record.id),
        )

    score = extraction.mood.score
    if score is not None:
        db.execute(
            """INSERT INTO mood_points(call_id,elder_id,ts,concern_score,status,top_emotion,flags_json)
               VALUES(?,?,?,?,?,?,?)""",
            (record.id, elder_id, record.startedAt, (5 - score) / 4,
             "watch" if score <= 2 else "stable", "self-reported", "[]"),
        )


def _store_call(record: CallRecord) -> dict[str, str]:
    with closing(connect()) as db, db:
        elder_id = _demo_elder(db)
        answered = record.status == "answered"
        turns = record.transcript if answered else []
        flags = signals.red_flags("\n".join(turn.text for turn in turns if turn.speaker == "elder"))
        transcript = "\n".join(
            f"{'AI' if turn.speaker == 'ai' else 'ผู้สูงอายุ'}: {turn.text}" for turn in turns
        )
        extraction = record.extraction
        summary = extraction.summary if extraction else ""
        created = db.execute(
            """INSERT INTO calls(id,elder_id,started_at,answered,mode,transcript_th,summary_th,
               summary_en,warm_detail,red_flags_json,extraction_json)
               VALUES(?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING""",
            (record.id, elder_id, record.startedAt, int(answered), "voice", transcript, summary, summary, "",
             json.dumps([asdict(flag) for flag in flags], ensure_ascii=False),
             extraction.model_dump_json() if extraction else "{}"),
        ).rowcount
        if not created:
            existing = db.execute("SELECT elder_id FROM calls WHERE id=?", (record.id,)).fetchone()
            return {"status": "already_recorded", "call_id": record.id, "elder_id": existing["elder_id"]}

        if extraction is not None:
            _store_extraction(db, record, elder_id, extraction)
        # The existing dashboard signals derive trends from these rows and read red flags as open alerts.
        for index, flag in enumerate(flags):
            db.execute(
                "INSERT INTO alerts(id,elder_id,kind,severity,reason,created_at) VALUES(?,?,?,?,?,?)",
                (f"{record.id}:red-flag:{index}", elder_id, flag.category, flag.severity, flag.phrase, record.startedAt),
            )
        return {"status": "recorded", "call_id": record.id, "elder_id": elder_id}


@router.post("/calls")
def ingest_call(record: CallRecord) -> dict[str, str]:
    return _store_call(record)


@router.post("/call-status")
def ingest_call_status(event: CallStatusEvent) -> dict[str, str]:
    if event.status != "no_answer":
        return {"status": "ignored", "call_id": event.callId}
    return _store_call(CallRecord(
        id=event.callId, elderId=event.elderId, startedAt=event.at, endedAt=None,
        status=event.status, transcript=[], extraction=None,
    ))
