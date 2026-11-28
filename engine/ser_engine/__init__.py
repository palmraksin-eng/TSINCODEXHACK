"""THAI-SER test engine: emotion + prosody checks for Thai elderly check-in calls."""

__version__ = "0.1.0"

# THAI-SER label order as published in the HuggingFace parquet export (awghuku/thai_ser).
THAISER_LABELS = {0: "anger", 1: "frustration", 2: "happiness", 3: "neutral", 4: "sadness"}
EMOTIONS = ["neutral", "anger", "happiness", "sadness", "frustration"]
