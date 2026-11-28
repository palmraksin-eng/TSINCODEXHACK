"""Per-person baselines: compare each call against that person's own history.

Design rules (from the product plan):
- Never judge a single call on absolute values; score deviation from the person's rolling baseline.
- Emotion-model probabilities are a weak signal and get half the weight of prosody.
- Need >= MIN_BASELINE prior calls before any verdict; alerts are excluded from the baseline so a
  bad week doesn't become the new normal.
- One bad call is 'watch'; a sustained run of concerning calls escalates to 'alert'.
"""

from __future__ import annotations

import json
import math
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Dict, List, Optional

import numpy as np

MIN_BASELINE = 3
WINDOW = 10

# feature -> (direction, scale floor, weight, label). direction +1: higher is more concerning.
SIGNALS: Dict[str, tuple] = {
    # Weights set from a held-out analysis of which signals fired on true vs false alerts
    # (see README "How the weights were chosen"). Validated on a separate set of speakers.
    "p_sadness":     (+1, 0.05, 1.0,  "model: sadness probability"),
    "pause_ratio":   (+1, 0.03, 1.0,  "share of time paused"),
    "mean_pause_s":  (+1, 0.10, 0.75, "average pause length (s)"),
    "talk_time_s":   (-1, 5.00, 0.75, "talk time on the call (s)"),
    "f0_std_st":     (-1, 0.15, 0.4,  "pitch variation (semitones)"),
    "f0_range_st":   (-1, 0.40, 0.4,  "pitch range (semitones)"),
    "energy_dyn_db": (-1, 0.75, 0.4,  "loudness variation (dB)"),
    "p_happiness":   (-1, 0.05, 0.3,  "model: happiness probability"),
    "onset_rate":    (-1, 0.20, 0.2,  "articulation rate (onsets/s)"),
    # p_frustration deliberately excluded: it fired more often on good calls than bad ones.
}

WATCH, ALERT = 0.75, 1.5
FLAG_Z = 2.0


def _now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def flatten(prosody: Dict, emotion: Optional[Dict], meta: Optional[Dict]) -> Dict[str, float]:
    """Merge prosody, emotion probs (as p_<emotion>) and call metadata into one numeric dict."""
    x: Dict[str, float] = {}
    for k, v in (prosody or {}).items():
        if isinstance(v, (int, float)) and v is not None:
            x[k] = float(v)
    for k, v in ((emotion or {}).get("probs") or {}).items():
        x[f"p_{k}"] = float(v)
    for k, v in (meta or {}).items():
        if isinstance(v, (int, float)) and not isinstance(v, bool):
            x[k] = float(v)
    if "talk_time_s" not in x and "speech_s" in x:
        x["talk_time_s"] = x["speech_s"]
    return x


@dataclass
class Verdict:
    status: str                # building_baseline | stable | watch | alert | missed_call
    concern_score: Optional[float]
    flags: List[Dict]
    baseline_n: int
    reasons: List[str]

    def to_dict(self) -> dict:
        return {"status": self.status, "concern_score": self.concern_score, "baseline_n": self.baseline_n,
                "flags": self.flags, "reasons": self.reasons}


def score(history: List[Dict[str, float]], current: Dict[str, float],
          prior_statuses: Optional[List[str]] = None) -> Verdict:
    hist = history[-WINDOW:]
    n = len(hist)
    if n < MIN_BASELINE:
        return Verdict("building_baseline", None, [], n,
                       [f"{n}/{MIN_BASELINE} baseline calls collected; no verdict yet"])

    zs, weights, flags = [], [], []
    for feat, (direction, floor, w, label) in SIGNALS.items():
        if feat not in current:
            continue
        vals = np.array([h[feat] for h in hist if feat in h], dtype=float)
        if len(vals) < MIN_BASELINE:
            continue
        med = float(np.median(vals))
        mad = float(np.median(np.abs(vals - med))) * 1.4826
        scale = max(mad, floor)
        z = direction * (current[feat] - med) / scale
        z = float(np.clip(z, -4, 4))
        zs.append(z * w)
        weights.append(w)
        if z >= FLAG_Z and w >= 0.5:
            flags.append({"feature": feat, "label": label, "value": round(current[feat], 3),
                          "baseline_median": round(med, 3), "concern_z": round(z, 2)})

    if not weights:
        return Verdict("building_baseline", None, [], n, ["no comparable features in this call"])

    composite = round(sum(zs) / sum(weights), 3)
    flags.sort(key=lambda f: -f["concern_z"])
    reasons = []
    # Overall direction must agree before flags count: one odd feature on a good day is noise.
    if composite >= ALERT or (len(flags) >= 3 and composite >= WATCH):
        status = "alert"
        reasons.append(f"concern score {composite} with {len(flags)} flagged signals")
    elif composite >= WATCH or (len(flags) >= 2 and composite > 0.25):
        status = "watch"
        reasons.append(f"concern score {composite}; {len(flags)} signal(s) outside usual range")
    else:
        status = "stable"
        reasons.append(f"within usual range (concern score {composite})"
                       + (f"; noted {len(flags)} isolated signal(s)" if flags else ""))

    recent = (prior_statuses or [])[-2:]
    if status == "watch" and len(recent) == 2 and all(s in ("watch", "alert") for s in recent):
        status = "alert"
        reasons.append("sustained: third concerning call in a row")
    # Hysteresis: don't clear someone off the triage queue on one middling call after an alert.
    if status == "stable" and recent and recent[-1] == "alert" and composite > 0.25:
        status = "watch"
        reasons.append("not yet back to usual after a recent alert")
    return Verdict(status, composite, flags, n, reasons)


class BaselineStore:
    """JSON-file store of call records per person. Swap for your real DB tomorrow."""

    def __init__(self, path: str | Path):
        self.path = Path(path)
        self.data: Dict[str, Dict] = json.loads(self.path.read_text()) if self.path.exists() else {}

    def records(self, person: str) -> List[Dict]:
        return self.data.get(person, {}).get("records", [])

    def assess(self, person: str, prosody: Dict, emotion: Optional[Dict] = None,
               meta: Optional[Dict] = None, ts: Optional[str] = None, save: bool = True) -> Dict:
        meta = dict(meta or {})
        recs = self.records(person)
        if meta.get("answered") is False:
            verdict = Verdict("missed_call", None, [], len(recs), ["call not answered"])
            current = {}
        else:
            current = flatten(prosody, emotion, meta)
            usable = [r for r in recs if r["verdict"]["status"] not in ("alert", "missed_call")]
            history = [r["features"] for r in usable]
            statuses = [r["verdict"]["status"] for r in recs if r["verdict"]["status"] != "missed_call"]
            verdict = score(history, current, statuses)

        missed_streak = 0
        for r in reversed(recs + [{"verdict": {"status": verdict.status}}]):
            if r["verdict"]["status"] == "missed_call":
                missed_streak += 1
            else:
                break
        record = {"ts": ts or _now(), "features": current, "emotion": emotion, "meta": meta,
                  "verdict": verdict.to_dict()}
        if save:
            self.data.setdefault(person, {"records": []})["records"].append(record)
            self.path.parent.mkdir(parents=True, exist_ok=True)
            self.path.write_text(json.dumps(self.data, ensure_ascii=False, indent=1))
        out = {"person_id": person, "ts": record["ts"], **verdict.to_dict(),
               "missed_streak": missed_streak, "emotion": emotion,
               "prosody": {k: v for k, v in (prosody or {}).items()}}
        if missed_streak >= 3:
            out["escalation"] = "3 missed calls: notify family / village health volunteer"
        return out
