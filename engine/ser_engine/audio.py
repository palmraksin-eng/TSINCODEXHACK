"""Audio loading, resampling and telephone-channel simulation."""

from __future__ import annotations

import io
from pathlib import Path
from typing import Union

import librosa
import numpy as np
import soundfile as sf
from scipy.signal import butter, sosfiltfilt

TARGET_SR = 16000
AudioSource = Union[str, Path, bytes]


def load(source: AudioSource, sr: int = TARGET_SR) -> np.ndarray:
    """Load any soundfile-readable audio (wav/flac/ogg) as mono float32 at `sr`."""
    if isinstance(source, (bytes, bytearray)):
        data, file_sr = sf.read(io.BytesIO(source), dtype="float32", always_2d=True)
    else:
        data, file_sr = sf.read(str(source), dtype="float32", always_2d=True)
    y = data.mean(axis=1)
    if file_sr != sr:
        y = librosa.resample(y, orig_sr=file_sr, target_sr=sr)
    return np.ascontiguousarray(y, dtype=np.float32)


def normalise(y: np.ndarray, peak: float = 0.95) -> np.ndarray:
    m = float(np.max(np.abs(y))) if y.size else 0.0
    return y if m < 1e-8 else (y / m * peak).astype(np.float32)


def phone_sim(y: np.ndarray, sr: int = TARGET_SR, snr_db: float | None = 30.0,
              seed: int = 0) -> np.ndarray:
    """Simulate a narrowband phone call: 8 kHz, 300-3400 Hz band, 8-bit mu-law, light noise.

    Returns audio back at `sr` so it can go through the same pipeline as clean audio.
    """
    y8 = librosa.resample(y, orig_sr=sr, target_sr=8000)
    sos = butter(6, [300, 3400], btype="bandpass", fs=8000, output="sos")
    y8 = sosfiltfilt(sos, y8).astype(np.float32)
    y8 = normalise(y8, 0.9)
    y8 = librosa.mu_expand(librosa.mu_compress(y8, mu=255, quantize=True), mu=255, quantize=True)
    if snr_db is not None:
        rng = np.random.default_rng(seed)
        p_sig = float(np.mean(y8 ** 2)) + 1e-12
        noise = rng.normal(0, np.sqrt(p_sig / (10 ** (snr_db / 10))), size=y8.shape)
        y8 = y8 + noise.astype(np.float32)
    out = librosa.resample(y8.astype(np.float32), orig_sr=8000, target_sr=sr)
    return np.clip(out, -1.0, 1.0).astype(np.float32)


def to_wav_bytes(y: np.ndarray, sr: int = TARGET_SR) -> bytes:
    buf = io.BytesIO()
    sf.write(buf, y, sr, format="WAV", subtype="PCM_16")
    return buf.getvalue()
