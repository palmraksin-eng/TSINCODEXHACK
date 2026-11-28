"""Deterministic caregiver actions derived from the shared signal rules."""

from __future__ import annotations

import json
import os
import re
import unicodedata
from typing import Any
from urllib.request import Request, urlopen

from backend.config import needs_contact_today
from backend.signals import elder_signals


ELDER_NICKNAME_EN = {
    "somsri": "Somsri", "boonmee": "Boonmee", "lamduan": "Lamduan", "somchai": "Somchai",
    "mali": "Mali", "pranee": "Pranee", "chai": "Chai", "duang": "Duang",
}


def _copy(reason_codes: set[str], sex: str) -> tuple[str, str, str, str, list[str], list[str]]:
    """Return action/explanation copy and call topics in Thai and English."""
    missed = "missed_doses" in reason_codes
    refill = "refill_due" in reason_codes
    low_mood = bool(reason_codes & {"mood_trend", "low_mood_and_missed_dose"})
    fall = "fall_reported" in reason_codes
    no_answer = "missed_calls" in reason_codes
    pronoun = "she" if sex == "F" else "he" if sex == "M" else "they"
    object_pronoun = "her" if sex == "F" else "him" if sex == "M" else "them"
    possessive = "her" if sex == "F" else "his" if sex == "M" else "their"

    if missed and refill:
        return (
            "โทรถามว่ายาเหลือพอถึงวันรับยาครั้งถัดไปหรือไม่ และช่วยประสานกับครอบครัว",
            "การพลาดยาและยาที่ใกล้หมดอาจหมายความว่ายาเหลือไม่พอ",
            f"Ask whether {pronoun} has enough medicine until the next refill and coordinate with family if needed.",
            f"Missed doses together with a refill due soon may mean {pronoun} is running low on medicine.",
            ["ยา", "การรับยา", "กิจวัตร"], ["medicine routine", "medicine supply", "family coordination"],
        )
    if fall:
        return (
            "โทรถามว่าตอนนี้ปลอดภัยดีไหม และต้องการให้ผู้ดูแลในพื้นที่ไปเยี่ยมหรือไม่",
            "มีการบันทึกเรื่องการหกล้ม จึงควรเริ่มจากตรวจสอบความปลอดภัยและความช่วยเหลือที่ต้องการ",
            f"Call to check whether {pronoun} is safe and whether an in-person visit would help.",
            f"A fall was reported, so first check {possessive} safety and whether {pronoun} wants in-person support.",
            ["ความปลอดภัย", "การหกล้ม", "ความช่วยเหลือในพื้นที่"], ["safety", "recent fall", "local support"],
        )
    if "low_mood_and_missed_dose" in reason_codes:
        return (
            "โทรพูดคุยอย่างใจเย็น ถามความรู้สึกและว่ามีอะไรทำให้กิจวัตรการใช้ยาติดขัด",
            "อารมณ์ที่ไม่สดใสต่อเนื่องพร้อมกับการพลาดยา อาจหมายถึงช่วงนี้กิจวัตรดูแลตัวเองทำได้ยากขึ้น",
            f"Call for a gentle check-in and ask how {pronoun} is feeling and whether anything is disrupting {possessive} usual routine.",
            f"Low mood over several days alongside missed doses may mean {possessive} usual routine has become harder.",
            ["ความรู้สึก", "กิจวัตรการใช้ยา", "ความช่วยเหลือ"], [f"how {pronoun} is feeling", "medicine routine", "support"],
        )
    if missed:
        return (
            "โทรถามว่ามีอะไรทำให้พลาดยา และช่วยประสานผู้ดูแลตามแผนเดิม",
            "มีการบันทึกการพลาดยา จึงควรถามก่อนว่ากิจวัตรติดขัดตรงไหน",
            "Call to ask what got in the way of the scheduled doses and coordinate the existing care plan.",
            f"Recent missed doses make it useful to ask what got in the way of {possessive} routine.",
            ["กิจวัตรการใช้ยา", "สิ่งที่ติดขัด", "ความช่วยเหลือ"], ["medicine routine", "what got in the way", "support"],
        )
    if refill:
        return (
            "โทรถามว่ายาเหลือพอถึงวันรับยาครั้งถัดไปหรือไม่",
            "มีสัญญาณว่ายาอาจใกล้หมด จึงควรตรวจสอบก่อนประสานการรับยา",
            f"Call to check whether {pronoun} has enough medicine until the next refill.",
            f"A refill may be due soon, so check whether {possessive} current supply is enough.",
            ["ยาเหลือเท่าไร", "วันรับยา", "การประสานกับครอบครัว"], ["medicine supply", "refill timing", "family coordination"],
        )
    if low_mood:
        return (
            "โทรถามไถ่ความรู้สึกและฟังว่าอยากให้ช่วยเรื่องใด",
            "แนวโน้มอารมณ์ช่วงนี้ควรติดตามด้วยการพูดคุยอย่างอ่อนโยน",
            f"Call to ask how {pronoun} has been feeling and listen for what support {pronoun} would like.",
            "The recent mood trend makes a gentle conversation a useful next step.",
            ["ความรู้สึกช่วงนี้", "สิ่งที่อยากให้ช่วย"], [f"how {pronoun} has been feeling", f"support {pronoun} wants"],
        )
    if no_answer:
        return (
            "ลองโทรอีกครั้ง และประสานผู้ช่วยในพื้นที่หากยังติดต่อไม่ได้",
            "ยังติดต่อในการโทรตามกำหนดไม่ได้หลายครั้ง จึงควรลองอีกช่องทางหนึ่ง",
            f"Try another call and ask the local helper to check in if {pronoun} still cannot be reached.",
            f"Several scheduled calls have gone unanswered, so another contact route may help {object_pronoun}.",
            ["การติดต่อ", "ผู้ช่วยในพื้นที่"], [f"reaching {object_pronoun}", "local helper"],
        )
    return (
        "โทรเช็กความเป็นอยู่และถามว่าต้องการให้ช่วยเรื่องใด",
        "มีรายการติดตามที่ควรตรวจสอบกับผู้สูงอายุโดยตรง",
        f"Call to check how {pronoun} is doing and ask what support {pronoun} would like.",
        "The recorded follow-up is best checked directly with the elder.",
        ["ความเป็นอยู่", "ความช่วยเหลือที่ต้องการ"], ["how she is doing", "support she wants"],
    )


def _polish_copy(copy: dict[str, Any]) -> dict[str, Any]:
    """Optionally polish phrasing; deterministic copy remains the fallback."""
    key = os.getenv("OPENAI_API_KEY")
    if not key:
        return copy
    original = {name: copy[name] for name in ("action_th", "explanation_th", "action_en", "explanation_en")}
    prompt = (
        "Polish the wording in this JSON only. Return JSON with the same four keys. "
        "Do not add, remove, infer, or change facts, advice, certainty, names, quantities, or timing. "
        "Keep each value to one sentence and preserve its language. If a safe wording-only edit is not possible, copy the value exactly.\n"
        + json.dumps(original, ensure_ascii=False)
    )
    try:
        payload = json.dumps({
            "model": os.getenv("OPENAI_CARE_PLAN_MODEL", "gpt-4o-mini"),
            "input": prompt,
            "text": {"format": {"type": "json_object"}},
        }).encode()
        request = Request("https://api.openai.com/v1/responses", data=payload,
                          headers={"Authorization": f"Bearer {key}", "Content-Type": "application/json"})
        with urlopen(request, timeout=5) as response:
            result = json.loads(response.read().decode())
        text = result.get("output_text")
        if not text:
            text = next((part.get("text") for item in result.get("output", [])
                         for part in item.get("content", []) if part.get("type") == "output_text"), None)
        polished = json.loads(text) if isinstance(text, str) else None
        if not isinstance(polished, dict):
            return copy
        # Only punctuation/casing/spacing may change; content words and Thai text must stay exact.
        for name, value in original.items():
            candidate = polished.get(name)
            if not isinstance(candidate, str) or not candidate.strip() or len(candidate) > max(220, len(value) * 2):
                return copy
            if name.endswith("_en"):
                source_words = re.findall(r"[a-z0-9']+", value.casefold())
                candidate_words = re.findall(r"[a-z0-9']+", candidate.casefold())
                if source_words != candidate_words:
                    return copy
            else:
                strip_format = lambda text: "".join(ch for ch in unicodedata.normalize("NFKC", text)
                                                     if not ch.isspace() and not unicodedata.category(ch).startswith("P"))
                if strip_format(value) != strip_format(candidate):
                    return copy
        return {**copy, **{name: polished[name].strip() for name in original}}
    except Exception:
        return copy


def todays_plan(db: Any, limit: int = 3) -> list[dict[str, Any]]:
    """Build up to three deterministic actions for the highest-priority elders."""
    rows = db.execute("SELECT * FROM elders WHERE opted_out=0").fetchall()
    candidates = []
    for elder in rows:
        signals = elder_signals(elder["id"], db)
        if not needs_contact_today(signals.score):
            continue
        reason_codes = {reason.code for reason in signals.reasons}
        action_th, explanation_th, action_en, explanation_en, topics_th, topics_en = _copy(reason_codes, str(elder["sex"]))
        copy = _polish_copy({"action_th": action_th, "explanation_th": explanation_th,
                             "action_en": action_en, "explanation_en": explanation_en})
        elder_name = str(elder["name_th"])
        nickname = str(elder["nickname_th"])
        nickname_en = ELDER_NICKNAME_EN.get(str(elder["id"]), "the elder")
        candidates.append({
            "elder": {"id": elder["id"], "name_th": elder_name, "nickname_th": nickname,
                      "province": elder["province"]},
            "action_th": copy["action_th"], "explanation_th": copy["explanation_th"],
            "action_en": copy["action_en"], "explanation_en": copy["explanation_en"],
            "suggested_topics_th": topics_th, "suggested_topics_en": topics_en,
            "line_message_th": f"สวัสดีค่ะ วันนี้ผู้ดูแลจะโทรติดตาม {elder_name} เรื่องความเป็นอยู่และการดูแลตามแผนนะคะ หากครอบครัวสะดวกช่วยประสานได้เลยค่ะ",
            "line_message_en": f"Hello, the care team is checking in with {nickname_en} today about wellbeing and the existing care plan. Please reply if the family can help coordinate.",
            "reason_codes": sorted(reason_codes),
            "priority": signals.score,
        })
    candidates.sort(key=lambda item: (-item["priority"], item["elder"]["id"]))
    for item in candidates:
        item.pop("priority")
    return candidates[:limit]
