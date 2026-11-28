"""THAI-SER loader for the HuggingFace parquet export (awghuku/thai_ser, CC BY-SA 4.0).

Credit: AIResearch, VISTEC, depa, Chulalongkorn University; sponsored by AIS.
Shards are ~500 MB each (6 in total). Download once, reuse from --data-dir.
"""

from __future__ import annotations

import re
from pathlib import Path
from typing import Iterator, List, Optional

import requests

from . import THAISER_LABELS

HF_PARQUET_API = "https://huggingface.co/api/datasets/awghuku/thai_ser/parquet"
NAME_RE = re.compile(r"^(?P<session>[a-z]\d+)_(?P<mic>[a-z]+)_(?P<actor>actor\d+)_(?P<take>[a-z]+\d*)")


def shard_urls() -> List[str]:
    r = requests.get(HF_PARQUET_API, timeout=30)
    r.raise_for_status()
    return r.json()["default"]["train"]


def ensure_shards(data_dir: str | Path, shards: List[int]) -> List[Path]:
    d = Path(data_dir)
    d.mkdir(parents=True, exist_ok=True)
    paths, urls = [], None
    for i in shards:
        p = d / f"{i}.parquet"
        if not p.exists():
            urls = urls or shard_urls()
            print(f"downloading shard {i} -> {p} (~500 MB)")
            tmp = p.with_suffix(".part")
            with requests.get(urls[i], stream=True, timeout=60) as r:
                r.raise_for_status()
                with open(tmp, "wb") as f:
                    for chunk in r.iter_content(1 << 20):
                        f.write(chunk)
            tmp.rename(p)
        paths.append(p)
    return paths


def parse_name(name: str) -> dict:
    m = NAME_RE.match(name)
    return m.groupdict() if m else {"session": "unknown", "mic": "unknown", "actor": name.split("_")[0], "take": ""}


def iter_thaiser(paths: List[Path], limit_per_class: Optional[int] = None,
                 labels: Optional[List[str]] = None) -> Iterator[dict]:
    import pyarrow.parquet as pq
    counts: dict = {}
    for p in paths:
        pf = pq.ParquetFile(p)
        for batch in pf.iter_batches(batch_size=64):
            for a, lab in zip(batch.column("audio").to_pylist(), batch.column("label").to_pylist()):
                label = THAISER_LABELS[int(lab)]
                if labels and label not in labels:
                    continue
                if limit_per_class and counts.get(label, 0) >= limit_per_class:
                    continue
                counts[label] = counts.get(label, 0) + 1
                yield {"name": a["path"], "label": label, "bytes": a["bytes"], **parse_name(a["path"])}
