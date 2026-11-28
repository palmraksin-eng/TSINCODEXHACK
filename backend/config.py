"""Dashboard policy thresholds shared by queue grouping and action planning."""

CONTACT_TODAY_SCORE_GT = 30
KEEP_AN_EYE_SCORE_GT = 10


def triage_tier(score: int) -> str:
    if score > CONTACT_TODAY_SCORE_GT:
        return "contact_today"
    if score > KEEP_AN_EYE_SCORE_GT:
        return "keep_an_eye"
    return "doing_fine"


def needs_contact_today(score: int) -> bool:
    return score > CONTACT_TODAY_SCORE_GT
