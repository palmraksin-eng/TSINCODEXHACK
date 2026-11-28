"""Quick-train an emotion classifier on THAI-SER with a speaker-independent (grouped-by-actor) split.

Use --phone-aug to train on simulated 8 kHz phone audio, which is what the call agent will hear.
"""

from __future__ import annotations

import json
import time
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path
from typing import List, Optional

import numpy as np

from .audio import load, phone_sim
from .features import embed


def _featurise(args):
    b, phone, seed = args
    y = load(b)
    if phone:
        y = phone_sim(y, seed=seed)
    return embed(y)


def featurise(items: List[dict], phone: bool, workers: int = 0) -> np.ndarray:
    jobs = [(it["bytes"], phone, i) for i, it in enumerate(items)]
    if workers and workers > 1:
        with ProcessPoolExecutor(workers) as ex:
            return np.stack(list(ex.map(_featurise, jobs, chunksize=16)))
    return np.stack([_featurise(j) for j in jobs])


def build_pipeline(kind: str = "logreg"):
    from sklearn.linear_model import LogisticRegression
    from sklearn.pipeline import make_pipeline
    from sklearn.preprocessing import StandardScaler
    if kind == "hgb":
        from sklearn.ensemble import HistGradientBoostingClassifier
        return make_pipeline(StandardScaler(), HistGradientBoostingClassifier(
            max_iter=300, learning_rate=0.08, class_weight="balanced", random_state=0))
    return make_pipeline(StandardScaler(), LogisticRegression(
        max_iter=3000, C=0.5, class_weight="balanced"))


def metrics(y_true: List[str], y_pred: List[str], labels: List[str]) -> dict:
    from sklearn.metrics import accuracy_score, balanced_accuracy_score, confusion_matrix, f1_score
    cm = confusion_matrix(y_true, y_pred, labels=labels)
    recall = {l: round(float(cm[i, i] / cm[i].sum()), 3) if cm[i].sum() else None for i, l in enumerate(labels)}
    return {"n": len(y_true), "accuracy": round(accuracy_score(y_true, y_pred), 3),
            "balanced_accuracy": round(balanced_accuracy_score(y_true, y_pred), 3),
            "macro_f1": round(f1_score(y_true, y_pred, labels=labels, average="macro"), 3),
            "chance": round(1 / len(labels), 3), "per_class_recall": recall,
            "labels": labels, "confusion_matrix": cm.tolist()}


def run(items: List[dict], out: Path, phone_aug: bool, folds: int, model_kind: str,
        workers: int, eval_phone: bool) -> dict:
    from joblib import dump
    from sklearn.model_selection import GroupKFold

    labels = sorted({it["label"] for it in items})
    y = np.array([it["label"] for it in items])
    groups = np.array([it["actor"] for it in items])
    t0 = time.time()
    X_train_cond = featurise(items, phone=phone_aug, workers=workers)
    # Also featurise the opposite condition so we can report clean vs phone generalisation.
    X_phone = X_train_cond if phone_aug else (featurise(items, phone=True, workers=workers) if eval_phone else None)
    X_clean = X_train_cond if not phone_aug else (featurise(items, phone=False, workers=workers) if eval_phone else None)
    print(f"featurised {len(items)} clips in {time.time() - t0:.0f}s")

    n_groups = len(set(groups))
    k = min(folds, n_groups)
    preds = {"clean": np.empty(len(y), dtype=object), "phone": np.empty(len(y), dtype=object)}
    for tr, te in GroupKFold(n_splits=k).split(X_train_cond, y, groups):
        pipe = build_pipeline(model_kind).fit(X_train_cond[tr], y[tr])
        if X_clean is not None:
            preds["clean"][te] = pipe.predict(X_clean[te])
        if X_phone is not None:
            preds["phone"][te] = pipe.predict(X_phone[te])

    report = {"trained_on": "phone_sim" if phone_aug else "clean", "model": model_kind,
              "split": f"GroupKFold(k={k}) by actor ({n_groups} actors): speakers never seen in training",
              "class_counts": {l: int((y == l).sum()) for l in labels}, "cv": {}}
    for cond in ("clean", "phone"):
        X = X_clean if cond == "clean" else X_phone
        if X is not None:
            report["cv"][f"test_on_{cond}"] = metrics(list(y), list(preds[cond]), labels)

    final = build_pipeline(model_kind).fit(X_train_cond, y)
    out.parent.mkdir(parents=True, exist_ok=True)
    dump({"pipeline": final, "labels": labels, "phone_aug": phone_aug, "model": model_kind,
          "feature_version": "embed-v1", "n_train": len(y), "cv": report["cv"]}, out)
    out.with_suffix(".report.json").write_text(json.dumps(report, indent=1))
    return report
