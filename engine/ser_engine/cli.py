"""Command-line entry point:  python -m ser_engine <command> ...

Commands
  features   prosody features for one or more clips (clean and/or phone-simulated)
  smoke      health-check an emotion backend and run it on clips, clean vs phone-sim side by side
  train      quick-train a THAI-SER classifier with a speaker-independent split
  eval       score a backend on your own labelled clips (CSV: path,label)
  call       assess one check-in call against that person's baseline -> JSON for the copilot
  demo       seed a realistic baseline -> decline story from THAI-SER clips of one actor
  baseline-eval  measure the alert logic across every speaker: false alarms vs detected declines
"""

from __future__ import annotations

import argparse
import csv
import json
import sys
import time
from pathlib import Path

from . import EMOTIONS
from .audio import load, phone_sim
from .backends import make_backend
from .baseline import BaselineStore
from .features import prosody


def _emit(obj, out: str | None = None):
    text = json.dumps(obj, ensure_ascii=False, indent=1)
    if out:
        Path(out).write_text(text)
        print(f"wrote {out}", file=sys.stderr)
    else:
        print(text)


def _backend(a):
    return make_backend(a.backend, url=getattr(a, "url", ""), model=getattr(a, "model", ""))


def cmd_features(a):
    rows = []
    for p in a.clips:
        y = load(p)
        row = {"clip": p, "clean": prosody(y)}
        if a.phone:
            row["phone"] = prosody(phone_sim(y))
        rows.append(row)
    _emit(rows, a.out)


def cmd_smoke(a):
    be = _backend(a)
    report = {"backend": be.name, "checks": []}
    if be.name == "vistec":
        ok = be.health()
        report["healthcheck"] = ok
        print(f"[{'PASS' if ok else 'FAIL'}] GET {be.url}/healthcheck", file=sys.stderr)
        if not ok:
            print("  Server not reachable. Start it from vistec-ser/vistec_ser/examples with "
                  "`uvicorn server:app`, and set inference.checkpoint_path in thaiser.yaml to a trained "
                  "checkpoint (none ships with the package).", file=sys.stderr)
            _emit(report, a.out)
            sys.exit(1)
    for p in a.clips:
        y = load(p)
        entry = {"clip": p, "duration_s": round(len(y) / 16000, 2)}
        for cond, audio in (("clean", y), ("phone", phone_sim(y))):
            t0 = time.perf_counter()
            res = be.predict(audio)
            entry[cond] = res.to_dict() if res else None
            entry[f"{cond}_total_ms"] = round((time.perf_counter() - t0) * 1000, 1)
        if entry["clean"] and entry["phone"]:
            entry["top_changed_on_phone"] = entry["clean"]["top"] != entry["phone"]["top"]
            entry["max_prob_shift"] = round(max(abs(entry["clean"]["probs"].get(k, 0) - entry["phone"]["probs"].get(k, 0))
                                                for k in entry["clean"]["probs"]), 3)
        report["checks"].append(entry)
        c = entry.get("clean") or {}
        ph = entry.get("phone") or {}
        print(f"[OK] {Path(p).name}: clean={c.get('top')} phone={ph.get('top')} "
              f"({entry['clean_total_ms']} ms)", file=sys.stderr)
    _emit(report, a.out)


def cmd_train(a):
    from .data import ensure_shards, iter_thaiser
    from .train import run
    shards = [int(s) for s in a.shards.split(",")]
    paths = ensure_shards(a.data_dir, shards)
    labels = a.labels.split(",") if a.labels else None
    items = list(iter_thaiser(paths, limit_per_class=a.limit_per_class, labels=labels))
    if a.exclude_actors:
        drop = set(a.exclude_actors.split(","))
        items = [it for it in items if it["actor"] not in drop]
    print(f"loaded {len(items)} clips from shards {shards}", file=sys.stderr)
    report = run(items, Path(a.out), phone_aug=a.phone_aug, folds=a.folds, model_kind=a.model_kind,
                 workers=a.workers, eval_phone=not a.no_cross_eval)
    _print_cv(report)
    print(f"saved model -> {a.out} and report -> {Path(a.out).with_suffix('.report.json')}", file=sys.stderr)


def _print_cv(report):
    for cond, m in report["cv"].items():
        print(f"\n== {cond} (trained on {report['trained_on']}; {report['split']})", file=sys.stderr)
        print(f"   accuracy {m['accuracy']}  balanced {m['balanced_accuracy']}  macro-F1 {m['macro_f1']}  "
              f"(chance {m['chance']}, n={m['n']})", file=sys.stderr)
        print("   recall: " + "  ".join(f"{k}={v}" for k, v in m["per_class_recall"].items()), file=sys.stderr)
        labs = m["labels"]
        print("   confusion (rows=true, cols=pred): " + " ".join(l[:5] for l in labs), file=sys.stderr)
        for l, row in zip(labs, m["confusion_matrix"]):
            print(f"     {l[:11]:<11} " + " ".join(f"{v:>5}" for v in row), file=sys.stderr)


def cmd_eval(a):
    from .train import metrics
    be = _backend(a)
    rows = list(csv.DictReader(open(a.labels_csv, newline="", encoding="utf-8")))
    base = Path(a.labels_csv).parent
    truth, pred = {"clean": [], "phone": []}, {"clean": [], "phone": []}
    for r in rows:
        path = Path(r["path"]) if Path(r["path"]).is_absolute() else base / r["path"]
        y = load(path)
        for cond, audio in (("clean", y), ("phone", phone_sim(y))):
            res = be.predict(audio)
            if res is None:
                raise SystemExit("eval needs an emotion backend (vistec or sklearn), not 'none'")
            truth[cond].append(r["label"].strip().lower())
            pred[cond].append(res.top)
    labels = sorted(set(truth["clean"]) | set(pred["clean"]) | set(pred["phone"]))
    report = {"backend": be.name, "cv": {f"test_on_{c}": metrics(truth[c], pred[c], labels) for c in truth},
              "trained_on": "n/a", "split": f"your labelled set ({len(rows)} clips)"}
    _print_cv(report)
    _emit(report, a.out)


def _parse_meta(pairs):
    meta = {}
    for p in pairs or []:
        k, _, v = p.partition("=")
        if v.lower() in ("true", "false"):
            meta[k] = v.lower() == "true"
        else:
            try:
                meta[k] = float(v)
            except ValueError:
                meta[k] = v
    return meta


def cmd_call(a):
    store = BaselineStore(a.store)
    meta = _parse_meta(a.meta)
    if meta.get("answered") is False:
        _emit(store.assess(a.person, {}, None, meta, ts=a.ts), a.out)
        return
    y = load(a.audio)
    if a.simulate_phone:
        y = phone_sim(y)
    feats = prosody(y)
    res = _backend(a).predict(y)
    _emit(store.assess(a.person, feats, res.to_dict() if res else None, meta, ts=a.ts), a.out)


def _make_call(items, seed=0, gap_s=0.4):
    """Join several utterances (with short silences) into one ~call-length clip, then phone-simulate."""
    import numpy as np
    parts = []
    for it in items:
        parts += [load(it["bytes"]), np.zeros(int(16000 * gap_s), dtype=np.float32)]
    return phone_sim(np.concatenate(parts), seed=seed)


def _actor_pools(paths):
    from .data import iter_thaiser
    by_actor: dict = {}
    for it in iter_thaiser(paths):
        by_actor.setdefault(it["actor"], {"good": [], "bad": []})
        if it["label"] in ("neutral", "happiness"):
            by_actor[it["actor"]]["good"].append(it)
        elif it["label"] in ("sadness", "frustration"):
            by_actor[it["actor"]]["bad"].append(it)
    for v in by_actor.values():
        v["good"].sort(key=lambda it: it["name"]); v["bad"].sort(key=lambda it: it["name"])
    return by_actor


def _run_story(store, person, pools, be, n_good, n_bad, per_call, seed0=0):
    from datetime import date, timedelta
    good, bad = pools["good"], pools["bad"]
    plan = [("good", good[i * per_call:(i + 1) * per_call]) for i in range(n_good)] + \
           [("bad", bad[i * per_call:(i + 1) * per_call]) for i in range(n_bad)]
    rows = []
    for i, (phase, items) in enumerate(plan):
        y = _make_call(items, seed=seed0 + i)
        feats = prosody(y)
        res = be.predict(y)
        out = store.assess(person, feats, res.to_dict() if res else None,
                           {"talk_time_s": feats.get("speech_s") or 0.0},
                           ts=(date(2026, 11, 1) + timedelta(days=i)).isoformat())
        rows.append({"day": i + 1, "phase": phase, "labels": sorted({it["label"] for it in items}),
                     "status": out["status"], "concern_score": out["concern_score"],
                     "top_flags": [f["label"] for f in out["flags"][:3]],
                     "model_top": res.top if res else None})
    return rows


def cmd_demo(a):
    """One actor's own voice: calm calls build the baseline, then sad/frustrated calls show a decline."""
    from .data import ensure_shards
    pools = _actor_pools(ensure_shards(a.data_dir, [int(x) for x in a.shards.split(",")]))
    need_g, need_b = a.baseline_calls * a.clips_per_call, a.decline_calls * a.clips_per_call
    ok = [k for k, v in pools.items() if len(v["good"]) >= need_g and len(v["bad"]) >= need_b]
    if not ok:
        raise SystemExit("no actor has enough clips; lower --clips-per-call or add shards")
    actor = a.actor or ok[0]
    store_path = Path(a.store)
    if store_path.exists():
        store_path.unlink()
    rows = _run_story(BaselineStore(store_path), a.person, pools[actor], _backend(a),
                      a.baseline_calls, a.decline_calls, a.clips_per_call)
    for r in rows:
        print(f"day {r['day']:>2} {r['phase']:<4} {','.join(r['labels']):<22} -> {r['status']:<17} "
              f"score={r['concern_score']}  {', '.join(r['top_flags'])}", file=sys.stderr)
    _emit({"person_id": a.person, "voice_source": f"THAI-SER {actor} (phone-simulated)",
           "timeline": rows, "store": str(store_path)}, a.out)


def cmd_baseline_eval(a):
    """Measure the alerting logic itself across many speakers: false alarms on good days vs catches on bad days."""
    import tempfile
    from .data import ensure_shards
    pools = _actor_pools(ensure_shards(a.data_dir, [int(x) for x in a.shards.split(",")]))
    need_g, need_b = a.baseline_calls * a.clips_per_call, a.decline_calls * a.clips_per_call
    drop = set(a.exclude_actors.split(",")) if a.exclude_actors else set()
    actors = [k for k, v in pools.items()
              if len(v["good"]) >= need_g and len(v["bad"]) >= need_b and k not in drop]
    be = _backend(a)
    tally = {"good_scored": 0, "good_flagged": 0, "good_alert": 0, "bad_scored": 0, "bad_flagged": 0, "bad_alert": 0}
    per_actor = []
    for n, actor in enumerate(actors):
        with tempfile.TemporaryDirectory() as td:
            rows = _run_story(BaselineStore(Path(td) / "s.json"), actor, pools[actor], be,
                              a.baseline_calls, a.decline_calls, a.clips_per_call, seed0=n * 100)
        first_bad = next((r["day"] for r in rows if r["phase"] == "bad" and r["status"] in ("watch", "alert")), None)
        for r in rows:
            if r["status"] == "building_baseline":
                continue
            k = r["phase"]
            tally[f"{k}_scored"] += 1
            tally[f"{k}_flagged"] += r["status"] in ("watch", "alert")
            tally[f"{k}_alert"] += r["status"] == "alert"
        per_actor.append({"actor": actor, "statuses": [r["status"] for r in rows],
                          "first_bad_day_flagged": first_bad})
        print(f"{actor}: " + " ".join(r["status"][:5] for r in rows), file=sys.stderr)
    def rate(x, n): return round(x / n, 3) if n else None
    detected = sum(1 for p in per_actor if p["first_bad_day_flagged"] is not None)
    summary = {
        "actors": len(actors), "calls_per_story": a.baseline_calls + a.decline_calls,
        "clips_per_call": a.clips_per_call, "backend": be.name,
        "false_flag_rate_good_calls": rate(tally["good_flagged"], tally["good_scored"]),
        "false_alert_rate_good_calls": rate(tally["good_alert"], tally["good_scored"]),
        "flag_rate_bad_calls": rate(tally["bad_flagged"], tally["bad_scored"]),
        "alert_rate_bad_calls": rate(tally["bad_alert"], tally["bad_scored"]),
        "people_whose_decline_was_caught": f"{detected}/{len(actors)}",
        "counts": tally,
    }
    print("\n" + json.dumps(summary, indent=1), file=sys.stderr)
    _emit({"summary": summary, "per_actor": per_actor}, a.out)


def main(argv=None):
    ap = argparse.ArgumentParser(prog="ser_engine", description=__doc__,
                                 formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)

    def backend_args(p, default="sklearn"):
        p.add_argument("--backend", choices=["sklearn", "vistec", "none"], default=default)
        p.add_argument("--model", default="models/thaiser_phone.joblib", help="sklearn model path")
        p.add_argument("--url", default="http://127.0.0.1:8000", help="vistec-ser server URL")

    p = sub.add_parser("features"); p.add_argument("clips", nargs="+")
    p.add_argument("--phone", action="store_true"); p.add_argument("--out"); p.set_defaults(fn=cmd_features)

    p = sub.add_parser("smoke"); p.add_argument("clips", nargs="+"); backend_args(p)
    p.add_argument("--out"); p.set_defaults(fn=cmd_smoke)

    p = sub.add_parser("train")
    p.add_argument("--data-dir", default="data/thaiser"); p.add_argument("--shards", default="0")
    p.add_argument("--out", default="models/thaiser_phone.joblib")
    p.add_argument("--phone-aug", action="store_true", help="train on simulated phone audio (recommended)")
    p.add_argument("--labels", default="", help=f"subset, e.g. neutral,happiness,sadness (all: {','.join(EMOTIONS)})")
    p.add_argument("--limit-per-class", type=int, default=None)
    p.add_argument("--folds", type=int, default=5)
    p.add_argument("--model-kind", choices=["logreg", "hgb"], default="logreg")
    p.add_argument("--workers", type=int, default=4)
    p.add_argument("--no-cross-eval", action="store_true", help="skip the clean-vs-phone cross check (faster)")
    p.add_argument("--exclude-actors", default="", help="comma list, e.g. to hold speakers out for baseline-eval")
    p.set_defaults(fn=cmd_train)

    p = sub.add_parser("eval"); p.add_argument("labels_csv"); backend_args(p)
    p.add_argument("--out"); p.set_defaults(fn=cmd_eval)

    p = sub.add_parser("call"); p.add_argument("--person", required=True); p.add_argument("--audio")
    backend_args(p); p.add_argument("--store", default="baselines.json")
    p.add_argument("--meta", nargs="*", help="key=value, e.g. talk_time_s=142 answered=true")
    p.add_argument("--ts"); p.add_argument("--simulate-phone", action="store_true")
    p.add_argument("--out"); p.set_defaults(fn=cmd_call)

    p = sub.add_parser("demo"); backend_args(p)
    p.add_argument("--data-dir", default="data/thaiser"); p.add_argument("--shards", default="0")
    p.add_argument("--person", default="som-yai-01"); p.add_argument("--actor")
    p.add_argument("--baseline-calls", type=int, default=6); p.add_argument("--decline-calls", type=int, default=4)
    p.add_argument("--clips-per-call", type=int, default=5)
    p.add_argument("--store", default="demo_baselines.json"); p.add_argument("--out")
    p.set_defaults(fn=cmd_demo)

    p = sub.add_parser("baseline-eval", help="measure false alarms vs detections across all speakers"); backend_args(p)
    p.add_argument("--data-dir", default="data/thaiser"); p.add_argument("--shards", default="0")
    p.add_argument("--baseline-calls", type=int, default=6); p.add_argument("--decline-calls", type=int, default=3)
    p.add_argument("--clips-per-call", type=int, default=4); p.add_argument("--out")
    p.add_argument("--exclude-actors", default="", help="comma list of speakers to skip (e.g. seen in training)")
    p.set_defaults(fn=cmd_baseline_eval)

    a = ap.parse_args(argv)
    if getattr(a, "cmd", None) == "call" and not a.audio and _parse_meta(a.meta).get("answered") is not False:
        ap.error("call needs --audio unless --meta answered=false")
    a.fn(a)


if __name__ == "__main__":
    main()
