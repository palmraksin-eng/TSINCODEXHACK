# THAI-SER test engine

A test and scoring engine for the elderly check-in call agent. It takes the audio from one call and returns a **stable / watch / alert** verdict, judged against that person's own history, as JSON the caregiver copilot can rank.

```
call audio ─► phone-channel sim (optional) ─► prosody features ─┐
                                            └► emotion model ────┴─► per-person baseline ─► verdict JSON
```

## Setup (5 minutes)

```bash
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
python -m pytest -q          # 11 tests, ~2 s, no dataset needed
```

Trained models (12 KB each) and four sample Thai clips are included, so everything below runs without downloading the dataset.

## Commands

| Command | What it does |
|---|---|
| `python -m ser_engine smoke samples/*.wav` | Runs the emotion backend on clips, clean vs. phone-simulated, side by side |
| `python -m ser_engine features clip.wav --phone` | Prosody features: pitch variation, pauses, talk time, etc. |
| `python -m ser_engine call --person somsri --audio call.wav` | **The one the product uses.** Scores a call against that person's baseline and appends it |
| `python -m ser_engine call --person somsri --meta answered=false` | Logs a missed call. Three in a row return an escalation |
| `python -m ser_engine eval samples/labels.csv` | Accuracy and confusion matrix on your own labelled clips (CSV `path,label`) |
| `python -m ser_engine train --phone-aug --shards 0` | Retrains the classifier on THAI-SER (downloads a ~500 MB shard) |
| `python -m ser_engine demo` | Builds a 10-day baseline-then-decline story from one actor's voice, for seeding the dashboard |
| `python -m ser_engine baseline-eval` | Measures the alert logic across every speaker: false alarms vs. caught declines |

Backends: `--backend sklearn` (default, included model), `--backend vistec --url http://127.0.0.1:8000` (the vistec-ser server), `--backend none` (prosody only).

### `call` output (what the copilot consumes)

```json
{
 "person_id": "somsri", "ts": "2026-11-28T09:12:00+00:00",
 "status": "alert",              // building_baseline | stable | watch | alert | missed_call
 "concern_score": 1.62,          // weighted mean deviation from her own baseline; >0 = worse
 "baseline_n": 6,
 "flags": [{"feature": "p_sadness", "label": "model: sadness probability",
            "value": 0.61, "baseline_median": 0.12, "concern_z": 4.0}],
 "reasons": ["concern score 1.62 with 3 flagged signals"],
 "missed_streak": 0,
 "emotion": {"backend": "sklearn", "top": "sadness", "probs": {...}},
 "prosody": {...}
}
```

Pass call metadata with `--meta talk_time_s=142` so talk time comes from the real call, not the clip.

## Results (all measured on speakers the model never heard)

**Emotion classifier, 5 classes, speaker-independent (grouped by actor), chance = 20%:**

| Trained on | Tested on clean audio | Tested on phone audio |
|---|---|---|
| Clean studio audio | 63.9% | **31.7%** ← collapses on phone calls |
| Simulated phone audio | 27.2% | **60.6%** ← use this one |

Humans score about 77% on this corpus. **The key finding: a studio-trained model (which is what vistec-ser produces) loses half its accuracy on phone audio.** Training on phone-simulated audio fixes it. Frustration is the weakest class (36–40% recall), sadness and neutral are the strongest.

**Alert logic (`baseline-eval`), 6 calm calls then 3 distressed calls per person, each call is 4 joined utterances, phone-simulated:**

| | Tuning speakers (28) | **Validation speakers (30, never tuned on)** |
|---|---|---|
| Good calls marked *alert* | 9.5% | **5.6%** |
| Good calls marked *watch* or *alert* | 28.6% | 22.2% |
| People whose decline was caught | 21/28 | **22/30 (73%)** |
| Prosody only, no emotion model | 14/28 caught | — |

Full numbers are in `results/`.

### How the weights were chosen

The first version (equal weights) produced false alerts on 21% of good calls. Counting which signals fired on true vs. false alerts showed:

- **Sadness probability** was the best signal (28 true vs. 9 false).
- **Pauses** were good (23 true vs. ~13 false).
- **Frustration probability** fired *more* on good calls than bad ones, so it is excluded.
- Pitch and articulation rate barely separated the two, so they are down-weighted.

The weights were set on one group of speakers and then validated on a separate group with a model trained on different speakers. That is the right-hand column above.

## Design rules built into the scoring

- No verdict until 3 calls are on record. Every score is a deviation from **that person's own** median (robust z-score), never an absolute value.
- The emotion model is one input among several, not the decision.
- Flags only count when the overall direction agrees: one odd feature on a good day stays *stable*.
- Three concerning calls in a row escalate *watch* to *alert*.
- Alert calls are excluded from the baseline, so a bad week doesn't become the new normal.
- Hysteresis: one middling call after an alert stays *watch* and doesn't clear the person from the queue.
- Three missed calls in a row return an escalation to family or the village health volunteer.

## Honest limitations (say these before a judge asks)

- **Acted speech.** THAI-SER is actors performing emotions in studio and Zoom sessions, not elderly people speaking spontaneously. Expect real-world accuracy to be lower.
- **Simulated phone channel.** `phone_sim` (8 kHz, 300–3400 Hz band, mu-law, light noise) approximates a call. Test on real recorded calls as soon as you have them.
- **Simulated "calls".** Each test call is 4 joined utterances, about 15–30 s. A real 2-minute call gives more stable features.
- **Emotion is a trend, not a diagnosis.** The output should prompt a human check, never replace one.

## vistec-ser notes

- The `vistec-ser` package **ships no trained weights**. Its server needs `inference.checkpoint_path` in `thaiser.yaml` pointing to a checkpoint you trained yourself.
- Its API is `POST /predict` with multipart field `audios`, and `GET /healthcheck`. Probabilities come back as percentage *strings*, and uploads are saved by filename, so duplicate names collide. `VistecHTTPBackend` handles all of this, and the test suite covers it with a fake server.
- Its default config uses 4 emotions (no frustration) and studio-audio features, so per the table above, expect it to degrade on phone audio.

## Data and credit

THAI-SER corpus, CC BY-SA 4.0: AIResearch, VISTEC, depa, Chulalongkorn University (Computer Engineering and Dramatic Arts), sponsored by AIS. Loaded from the HuggingFace parquet mirror `awghuku/thai_ser`. Sample clips in `samples/` are from that corpus (actor030) and fall under the same licence.
