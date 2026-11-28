"""Prosody features (for per-person baselines) and a fixed-length embedding (for the classifier).

Prosody features are designed to be compared *within one speaker over time*, not across people:
pitch is expressed in semitones around the speaker's own median, and loudness is measured after
peak normalisation so handset distance matters less.
"""

from __future__ import annotations

import math
from typing import Dict

import librosa
import numpy as np

from .audio import TARGET_SR, normalise

HOP = 320          # 20 ms at 16 kHz
FRAME = 1024
FMIN, FMAX = 65.0, 450.0
MIN_PAUSE_S = 0.25

PROSODY_KEYS = [
    "duration_s", "speech_s", "f0_median_hz", "f0_std_st", "f0_range_st", "voiced_ratio",
    "energy_db", "energy_dyn_db", "pause_ratio", "pauses_per_min", "mean_pause_s",
    "onset_rate", "centroid_hz",
]


def _nan_to_none(d: Dict[str, float]) -> Dict[str, float | None]:
    return {k: (None if (v is None or (isinstance(v, float) and math.isnan(v))) else v) for k, v in d.items()}


def prosody(y: np.ndarray, sr: int = TARGET_SR) -> Dict[str, float | None]:
    """Return interpretable prosody features. Missing values (e.g. no voiced speech) are None."""
    y = normalise(y)
    nan = float("nan")
    out: Dict[str, float] = {k: nan for k in PROSODY_KEYS}
    out["duration_s"] = round(len(y) / sr, 3)
    if len(y) < FRAME:
        return _nan_to_none(out)

    rms = librosa.feature.rms(y=y, frame_length=FRAME, hop_length=HOP)[0]
    db = 20 * np.log10(rms + 1e-10)
    thr = max(np.percentile(db, 95) - 30.0, -60.0)
    active = db > thr
    if active.sum() < 3:
        return _nan_to_none(out)

    zcr = librosa.feature.zero_crossing_rate(y, frame_length=FRAME, hop_length=HOP)[0]
    f0 = librosa.yin(y, fmin=FMIN, fmax=FMAX, sr=sr, frame_length=FRAME, hop_length=HOP)
    n = min(len(db), len(zcr), len(f0))
    db, active, zcr, f0 = db[:n], active[:n], zcr[:n], f0[:n]
    t = HOP / sr

    voiced = active & (zcr < 0.15) & (f0 > FMIN * 1.05) & (f0 < FMAX * 0.95)
    if voiced.sum() >= 5:
        med = float(np.median(f0[voiced]))
        keep = voiced & (f0 > med / 2.2) & (f0 < med * 2.2)  # drop octave errors
        st = 12 * np.log2(f0[keep] / med)
        out["f0_median_hz"] = round(med, 1)
        out["f0_std_st"] = round(float(np.std(st)), 3)
        out["f0_range_st"] = round(float(np.percentile(st, 90) - np.percentile(st, 10)), 3)
    out["voiced_ratio"] = round(float(voiced.sum() / max(active.sum(), 1)), 3)

    out["speech_s"] = round(float(active.sum() * t), 3)
    out["energy_db"] = round(float(np.mean(db[active])), 2)
    out["energy_dyn_db"] = round(float(np.std(db[active])), 2)

    # Pauses: silent runs inside the speech span (leading/trailing silence ignored).
    idx = np.flatnonzero(active)
    span = active[idx[0]: idx[-1] + 1]
    pauses, run = [], 0
    for a in span:
        if not a:
            run += 1
        else:
            if run * t >= MIN_PAUSE_S:
                pauses.append(run * t)
            run = 0
    span_s = len(span) * t
    out["pause_ratio"] = round(float((~span).sum() / max(len(span), 1)), 3)
    out["pauses_per_min"] = round(len(pauses) / span_s * 60, 2) if span_s > 0 else nan
    out["mean_pause_s"] = round(float(np.mean(pauses)), 3) if pauses else 0.0

    onsets = librosa.onset.onset_detect(y=y, sr=sr, hop_length=HOP, units="frames")
    onsets = onsets[onsets < n]
    out["onset_rate"] = round(float(active[onsets].sum() / max(out["speech_s"], 1e-6)), 3)

    cent = librosa.feature.spectral_centroid(y=y, sr=sr, n_fft=FRAME, hop_length=HOP)[0][:n]
    out["centroid_hz"] = round(float(np.mean(cent[active])), 1)
    return _nan_to_none(out)


# Classifier embedding: log-mel stats matching vistec-ser's front end (40 mel, 50 ms / 10 ms),
# plus MFCC + delta stats, plus prosody. ~170 dims, fast enough to featurise the whole corpus on a laptop.
EMBED_PROSODY = ["f0_std_st", "f0_range_st", "voiced_ratio", "energy_dyn_db", "pause_ratio",
                 "onset_rate", "centroid_hz", "f0_median_hz"]


def embed(y: np.ndarray, sr: int = TARGET_SR) -> np.ndarray:
    y = normalise(y)
    if len(y) < sr // 4:
        y = np.pad(y, (0, sr // 4 - len(y)))
    mel = librosa.feature.melspectrogram(y=y, sr=sr, n_fft=800, hop_length=160, n_mels=40)
    logmel = librosa.power_to_db(mel + 1e-10)
    mfcc = librosa.feature.mfcc(S=logmel, n_mfcc=20)
    d = librosa.feature.delta(mfcc, width=3) if mfcc.shape[1] >= 3 else np.zeros_like(mfcc)
    p = prosody(y, sr)
    pv = []
    for k in EMBED_PROSODY:
        v = p.get(k)
        pv += [0.0 if v is None else float(v), 1.0 if v is None else 0.0]
    vec = np.concatenate([logmel.mean(1), logmel.std(1), mfcc.mean(1), mfcc.std(1),
                          d.mean(1), d.std(1), np.asarray(pv, dtype=np.float32)])
    return np.nan_to_num(vec.astype(np.float32))
