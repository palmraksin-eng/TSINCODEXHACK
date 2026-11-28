"""Fast unit tests (synthetic audio, no dataset needed):  python -m pytest -q"""

import json
import threading
from http.server import BaseHTTPRequestHandler, HTTPServer

import numpy as np
import pytest

from ser_engine.audio import phone_sim, to_wav_bytes, load
from ser_engine.backends import VistecHTTPBackend, _normalise_probs
from ser_engine.baseline import BaselineStore, score
from ser_engine.features import embed, prosody

SR = 16000


def tone(f0=200.0, secs=3.0, gaps=()):
    t = np.arange(int(SR * secs)) / SR
    vib = 1 + 0.03 * np.sin(2 * np.pi * 5 * t)  # a little pitch movement
    y = 0.5 * np.sin(2 * np.pi * f0 * np.cumsum(vib) / SR).astype(np.float32)
    for a, b in gaps:
        y[int(a * SR):int(b * SR)] = 0
    return y


def test_phone_sim_is_band_limited_and_same_length():
    y = np.random.default_rng(0).normal(0, 0.2, SR * 2).astype(np.float32)
    p = phone_sim(y)
    assert abs(len(p) - len(y)) <= 2
    spec = np.abs(np.fft.rfft(p))
    freqs = np.fft.rfftfreq(len(p), 1 / SR)
    assert spec[freqs > 4500].mean() < 0.05 * spec[(freqs > 500) & (freqs < 3000)].mean()


def test_prosody_finds_pitch_and_pauses():
    smooth = prosody(tone(200))
    gappy = prosody(tone(200, secs=4, gaps=[(1.0, 1.6), (2.4, 3.0)]))
    assert 185 < smooth["f0_median_hz"] < 215
    assert gappy["pause_ratio"] > smooth["pause_ratio"] + 0.15
    assert gappy["pauses_per_min"] > 0


def test_prosody_handles_silence_and_tiny_clips():
    assert prosody(np.zeros(SR, dtype=np.float32))["f0_median_hz"] is None
    assert prosody(np.zeros(100, dtype=np.float32))["duration_s"] == pytest.approx(100 / SR, abs=1e-3)
    assert embed(np.zeros(100, dtype=np.float32)).shape == embed(tone()).shape


def test_wav_roundtrip():
    y = tone(secs=1)
    assert len(load(to_wav_bytes(y))) == len(y)


def _calm(i):
    rng = np.random.default_rng(i)
    return {"p_sadness": 0.1 + rng.normal(0, 0.01), "pause_ratio": 0.15 + rng.normal(0, 0.01),
            "mean_pause_s": 0.5 + rng.normal(0, 0.03), "f0_std_st": 2.0 + rng.normal(0, 0.1),
            "talk_time_s": 120 + rng.normal(0, 5)}


def test_needs_three_calls_before_a_verdict():
    assert score([_calm(0), _calm(1)], _calm(2)).status == "building_baseline"
    assert score([_calm(i) for i in range(5)], _calm(9)).status == "stable"


def test_decline_alerts_and_persists():
    hist = [_calm(i) for i in range(6)]
    bad = {"p_sadness": 0.6, "pause_ratio": 0.4, "mean_pause_s": 1.4, "f0_std_st": 0.8, "talk_time_s": 40}
    v = score(hist, bad)
    assert v.status == "alert"
    assert v.flags[0]["concern_z"] >= 2
    # one middling call right after an alert should not clear the person off the queue
    mild = dict(_calm(7), p_sadness=0.14, pause_ratio=0.18)
    assert score(hist, mild, ["stable", "alert"]).status == "watch"


def test_isolated_odd_signal_is_not_an_alarm():
    hist = [_calm(i) for i in range(6)]
    odd = dict(_calm(8), pause_ratio=0.3)          # one signal off, everything else normal
    assert score(hist, odd).status in ("stable", "watch")
    assert score(hist, odd).status != "alert"


def test_store_excludes_alerts_from_baseline_and_counts_missed_calls(tmp_path):
    st = BaselineStore(tmp_path / "b.json")
    for i in range(4):
        st.assess("p1", {}, None, {"talk_time_s": 120.0, "pause_ratio": 0.15, "mean_pause_s": 0.5}, ts=f"d{i}")
    out = None
    for i in range(3):
        out = st.assess("p1", {}, None, {"answered": False}, ts=f"m{i}")
    assert out["status"] == "missed_call" and out["missed_streak"] == 3 and "escalation" in out
    reloaded = BaselineStore(tmp_path / "b.json")
    assert len(reloaded.records("p1")) == 7


def test_probs_accept_percent_strings_and_alias_names():
    p = _normalise_probs({"neutral": "50.00", "angry": "25.00", "happy": "15.00", "sad": "10.00"})
    assert set(p) == {"neutral", "anger", "happiness", "sadness"}
    assert sum(p.values()) == pytest.approx(1.0)


class _FakeVistec(BaseHTTPRequestHandler):
    """Mimics vistec-ser's FastAPI server: GET /healthcheck, POST /predict (form field `audios`),
    probabilities returned as percentage strings keyed by the uploaded filename."""

    def log_message(self, *a):
        pass

    def do_GET(self):
        self._json({"status": "healthy"} if self.path == "/healthcheck" else {"detail": "nf"}, 200)

    def do_POST(self):
        body = self.rfile.read(int(self.headers["Content-Length"]))
        names = [seg.split(b'filename="')[1].split(b'"')[0].decode()
                 for seg in body.split(b"Content-Disposition")[1:] if b'name="audios"' in seg]
        self._json([{"name": n, "prob": {"neutral": "10.00", "anger": "5.00",
                                          "happiness": "15.00", "sadness": "70.00"}} for n in names], 200)

    def _json(self, obj, code):
        data = json.dumps(obj).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)


def test_vistec_client_against_fake_server():
    srv = HTTPServer(("127.0.0.1", 0), _FakeVistec)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    try:
        be = VistecHTTPBackend(f"http://127.0.0.1:{srv.server_port}")
        assert be.health()
        res = be.predict_many([tone(secs=1), tone(150, secs=1)])
        assert len(res) == 2 and all(r.top == "sadness" for r in res)
        assert res[0].probs["sadness"] == pytest.approx(0.70)
    finally:
        srv.shutdown()


def test_vistec_client_reports_unreachable_server():
    assert VistecHTTPBackend("http://127.0.0.1:9").health() is False
