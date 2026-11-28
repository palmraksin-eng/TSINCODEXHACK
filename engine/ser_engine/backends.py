"""Emotion backends. All return EmotionResult with probabilities in [0, 1] keyed by emotion name.

- VistecHTTPBackend: client for the vistec-ser FastAPI server (POST /predict, form field `audios`).
  NOTE: vistec-ser ships no trained weights; its server needs `inference.checkpoint_path` pointing at
  a checkpoint you trained yourself (e.g. with the authors' Colab). Probabilities come back as
  percentage *strings* ("45.23"), which this client converts.
- SklearnBackend: a fast classifier trained by `python -m ser_engine train` on THAI-SER.
- NullBackend: prosody only, no emotion model.
"""

from __future__ import annotations

import time
import uuid
from dataclasses import dataclass, field
from typing import Dict, List, Optional

import numpy as np
import requests

from .audio import TARGET_SR, to_wav_bytes

NAME_MAP = {  # normalise label spellings across backends
    "neutral": "neutral", "neu": "neutral",
    "anger": "anger", "angry": "anger", "ang": "anger",
    "happiness": "happiness", "happy": "happiness", "hap": "happiness",
    "sadness": "sadness", "sad": "sadness",
    "frustration": "frustration", "frustrated": "frustration", "fru": "frustration",
}


@dataclass
class EmotionResult:
    backend: str
    probs: Dict[str, float]
    latency_ms: float = 0.0
    meta: Dict[str, object] = field(default_factory=dict)

    @property
    def top(self) -> Optional[str]:
        return max(self.probs, key=self.probs.get) if self.probs else None

    def to_dict(self) -> dict:
        return {"backend": self.backend, "top": self.top,
                "probs": {k: round(v, 4) for k, v in self.probs.items()},
                "latency_ms": round(self.latency_ms, 1), **({"meta": self.meta} if self.meta else {})}


def _normalise_probs(raw: Dict[str, object]) -> Dict[str, float]:
    vals = {NAME_MAP.get(str(k).lower(), str(k).lower()): float(v) for k, v in raw.items()}
    total = sum(vals.values())
    if total > 1.5:  # percentages
        vals = {k: v / 100.0 for k, v in vals.items()}
        total = sum(vals.values())
    return {k: v / total for k, v in vals.items()} if total > 0 else vals


class NullBackend:
    name = "none"

    def predict(self, y: np.ndarray, sr: int = TARGET_SR) -> Optional[EmotionResult]:
        return None


class VistecHTTPBackend:
    name = "vistec"

    def __init__(self, url: str = "http://127.0.0.1:8000", timeout: float = 30.0):
        self.url = url.rstrip("/")
        self.timeout = timeout

    def health(self) -> bool:
        try:
            r = requests.get(f"{self.url}/healthcheck", timeout=5)
            return r.ok and r.json().get("status") == "healthy"
        except (requests.RequestException, ValueError):
            return False

    def predict_many(self, clips: List[np.ndarray], sr: int = TARGET_SR) -> List[EmotionResult]:
        # Unique filenames: the server saves uploads by filename and collides on duplicates.
        names = [f"clip_{uuid.uuid4().hex[:12]}.wav" for _ in clips]
        files = [("audios", (n, to_wav_bytes(c, sr), "audio/wav")) for n, c in zip(names, clips)]
        t0 = time.perf_counter()
        r = requests.post(f"{self.url}/predict", files=files, timeout=self.timeout)
        r.raise_for_status()
        ms = (time.perf_counter() - t0) * 1000 / max(len(clips), 1)
        by_name = {item.get("name"): item for item in r.json()}
        results = []
        for i, n in enumerate(names):
            item = by_name.get(n) or r.json()[i]
            results.append(EmotionResult(self.name, _normalise_probs(item["prob"]), ms))
        return results

    def predict(self, y: np.ndarray, sr: int = TARGET_SR) -> EmotionResult:
        return self.predict_many([y], sr)[0]


class SklearnBackend:
    name = "sklearn"

    def __init__(self, model_path: str):
        import joblib
        bundle = joblib.load(model_path)
        self.pipe = bundle["pipeline"]
        self.labels: List[str] = list(bundle["labels"])
        self.phone_trained: bool = bool(bundle.get("phone_aug", False))
        self.meta = {k: v for k, v in bundle.items() if k not in ("pipeline",)}

    def predict(self, y: np.ndarray, sr: int = TARGET_SR) -> EmotionResult:
        from .features import embed
        t0 = time.perf_counter()
        p = self.pipe.predict_proba(embed(y, sr)[None, :])[0]
        ms = (time.perf_counter() - t0) * 1000
        classes = [self.labels[int(c)] if not isinstance(c, str) else c for c in self.pipe.classes_]
        return EmotionResult(self.name, dict(zip(classes, map(float, p))), ms)


def make_backend(kind: str, url: str = "", model: str = ""):
    if kind == "vistec":
        return VistecHTTPBackend(url or "http://127.0.0.1:8000")
    if kind == "sklearn":
        if not model:
            raise SystemExit("--model is required for the sklearn backend (train one with `train`).")
        return SklearnBackend(model)
    if kind == "none":
        return NullBackend()
    raise SystemExit(f"unknown backend {kind!r}")
