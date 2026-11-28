# AGENTS.md: THAI-SER test engine

Instructions for coding agents (Codex, Claude Code) working in this repo.

## What this is

The voice-analysis core of **Phuean/Doolae**, built for the TSIN x OpenAI Codex Hackathon (Imperial College London, 28 Nov 2026, Health & Wellness track). The product has two parts:

1. An automated Thai phone agent that calls elderly people who live alone to check on medication, exercise and wellbeing.
2. A caregiver copilot that ranks many patients in a triage queue.

This engine sits between them: **call audio in, a per-person stable/watch/alert verdict out** (`python -m ser_engine call ...`), as JSON the copilot ranks on.

## Layout

```
ser_engine/
  audio.py      load/resample to 16 kHz mono; phone_sim() = 8 kHz, 300-3400 Hz, mu-law, noise
  features.py   prosody() = interpretable per-call features; embed() = 176-dim classifier vector
  backends.py   SklearnBackend (bundled model), VistecHTTPBackend (vistec-ser server), NullBackend
  baseline.py   SIGNALS weights, score(), BaselineStore (JSON file; swap for the real DB)
  data.py       THAI-SER parquet shards from HuggingFace (awghuku/thai_ser), ~500 MB each
  train.py      GroupKFold-by-actor training + metrics
  cli.py        features | smoke | train | eval | call | demo | baseline-eval
tests/          pytest, synthetic audio, includes a fake vistec-ser server
models/         thaiser_phone.joblib (trained on shard 0, phone-sim) = default model
results/        evaluation JSON backing every number in README.md
samples/        4 THAI-SER clips (actor030, unseen by the default model) + labels.csv
```

## Commands

```bash
pip install -r requirements.txt
python -m pytest -q                                   # must stay green
python -m ser_engine smoke samples/*.wav
python -m ser_engine call --person P --audio x.wav --meta talk_time_s=140
python -m ser_engine baseline-eval --shards 1 --exclude-actors actor029   # validation run
```

Dataset shards go in `data/thaiser/` (git-ignored). `train`, `demo` and `baseline-eval` download them on first use.

## Rules for changes

- **Speaker-independent evaluation only.** Split by `actor`, never randomly. Any model used in `baseline-eval` must not have seen those actors; use `--exclude-actors` or the other shard.
- **Don't tune on the validation speakers.** Change `SIGNALS` weights using shard-0 stories, then confirm on shard-1 stories with the shard-0 model. Re-run `results/` and update the README tables whenever behaviour changes.
- **Train on phone-simulated audio** (`--phone-aug`). Studio-trained models drop from 64% to 32% on phone audio.
- **Never judge a single call on absolute values.** Everything is a deviation from the person's own baseline, with at least 3 prior calls.
- **The emotion model is a weak signal** and must never be the sole trigger. Keep `p_frustration` out of `SIGNALS` unless new evidence shows it separates good calls from bad ones.

## Product safety rules (non-negotiable)

- The voice agent gives **no medical advice and never changes doses**. It only checks adherence against a schedule a clinician or caregiver entered.
- Red-flag phrases (chest pain, breathlessness, a fall, sudden confusion) go to a **deterministic** immediate human handoff, never a model judgement.
- **No raw audio retention.** Store features, transcripts and verdicts only. Consent is captured on the first call, and opt-out is per person.
- Emotion output is presented as a **trend**, never as a diagnosis.

## Hackathon context

- Code freeze and submission at **17:30 on Saturday 28 Nov**. Pitch is 3 minutes plus 2 minutes of Q&A.
- Judging: impact, innovation, **use of Codex**, technical implementation, pitch (20% each).
- This engine was written before the event as preparation. **Declare it in the submission** (the rules say to disclose prior work), and build the product on top of it with Codex on the day.
- Attribution required (CC BY-SA 4.0): THAI-SER by AIResearch, VISTEC, depa and Chulalongkorn, sponsored by AIS.
