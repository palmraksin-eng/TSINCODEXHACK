from backend.signals import priority, red_flags


def test_fixed_missed_dose_and_low_mood_rule_has_both_wordings() -> None:
    signals = priority({
        "elder_id": "somsri", "engine_status": "watch", "missed_doses_3d": 2,
        "low_mood_days": 3, "open_alerts": [],
    })
    assert signals.state == "worth_a_call"
    assert "Low mood for 3 days" in " ".join(signals.reason_texts("caretaker"))
    assert "missed medicine" in " ".join(signals.reason_texts("family"))
    assert "score" not in signals.as_dict("family")
    assert signals.as_dict("family")["flags"][0]["kind"] == "low_mood_missed_dose"
    assert [r.code for r in signals.reasons] == ["missed_doses", "low_mood_and_missed_dose", "mood_trend"]


def test_red_flags_use_only_supplied_terms() -> None:
    terms = [{"category": "fall", "phrase": "approved phrase"}]
    assert red_flags("She said an APPROVED   phrase today", terms) == [
        red_flags("approved phrase", terms)[0]
    ]
    assert red_flags("ล้ม", terms) == []
    assert red_flags("approved phrase", []) == []


def test_urgent_alert_ranks_first_and_has_family_copy() -> None:
    signals = priority({"elder_id": "x", "open_alerts": [
        {"severity": "urgent", "reason": "Urgent health concern"},
    ]})
    assert signals.score == 100
    assert signals.state == "needs_attention"
    assert signals.reason_texts("caretaker")[0] == "Urgent health concern"
    assert "parent right away" in signals.reason_texts("family")[0]
    family_flag = signals.as_dict("family")["flags"][0]
    assert family_flag["reason"] == "Something needs attention for your parent right away."


def test_family_flag_copy_does_not_expose_caretaker_reason() -> None:
    signals = priority({"elder_id": "x", "open_alerts": [
        {"kind": "fall", "severity": "watch", "reason": "Fall reported Tuesday"},
    ]})
    flags = signals.as_dict("family")["flags"]
    assert flags[0]["reason"] != "Fall reported Tuesday"
    assert "fall was reported" in flags[0]["reason"]
