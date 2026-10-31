"""ONNX Runtime inference for the Tamil name-variant matcher."""
from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import numpy as np
import onnxruntime as ort

try:
    from .features import FEATURE_NAMES, features
except ImportError:
    from features import FEATURE_NAMES, features

HERE = Path(__file__).resolve().parent
ML_DIR = HERE.parent
MODEL_PATH = ML_DIR / "models" / "matcher.onnx"
META_PATH = ML_DIR / "models" / "meta.json"

_session = None
_meta = None


def _load():
    global _session, _meta
    if _session is None:
        if not MODEL_PATH.exists() or not META_PATH.exists():
            raise FileNotFoundError(
                "Model files are missing. Run src/train.py from the ml directory first."
            )
        _meta = json.loads(META_PATH.read_text(encoding="utf-8"))
        if _meta.get("feature_names") != FEATURE_NAMES:
            raise ValueError("Model feature names do not match features.py.")
        _session = ort.InferenceSession(
            str(MODEL_PATH), providers=["CPUExecutionProvider"]
        )
    return _session, _meta


def _probability_map(raw: Any, classes: list[str]) -> dict[str, float]:
    """Normalize skl2onnx ZipMap or dense probability output."""
    if isinstance(raw, list) and raw and isinstance(raw[0], dict):
        row = raw[0]
        return {
            label: float(row.get(index, row.get(str(index), 0.0)))
            for index, label in enumerate(classes)
        }

    array = np.asarray(raw)
    if array.ndim == 2:
        array = array[0]
    return {
        label: float(array[index]) if index < len(array) else 0.0
        for index, label in enumerate(classes)
    }


def _reasons(a: str, b: str) -> list[str]:
    reasons: list[str] = []
    _, initials_a, mains_a = _parse_name(a)
    _, initials_b, mains_b = _parse_name(b)

    if bool(initials_a) != bool(initials_b):
        reasons.append("initial missing")
    if a.strip().lower() != b.strip().lower():
        reasons.append("spelling differs")
    if mains_a and mains_b:
        try:
            from .features import sound_key
        except ImportError:
            from features import sound_key
        key_a = sound_key(" ".join(sorted(mains_a)))
        key_b = sound_key(" ".join(sorted(mains_b)))
        if key_a and key_a == key_b:
            reasons.append("same sound key")
    return reasons[:3]


def _parse_name(value: str):
    try:
        from .features import parse
    except ImportError:
        from features import parse
    return parse(value)


def match(a: str, b: str) -> dict:
    """Return predicted label, its probability rounded to 2 decimals, and reasons."""
    if not isinstance(a, str) or not isinstance(b, str):
        raise TypeError("a and b must be strings.")
    if not a.strip() or not b.strip():
        return {"label": "low_confidence", "score": 0.0, "reasons": ["empty name"]}

    session, meta = _load()
    classes = meta["classes"]
    vector = np.asarray([features(a, b)], dtype=np.float32)
    input_name = session.get_inputs()[0].name
    outputs = session.run(None, {input_name: vector})

    predicted_index = int(np.asarray(outputs[0]).reshape(-1)[0])
    if predicted_index < 0 or predicted_index >= len(classes):
        raise ValueError(f"Unexpected ONNX class index: {predicted_index}")
    label = classes[predicted_index]

    # Classifier ONNX exports typically return label + probability map.
    probabilities = _probability_map(outputs[1], classes) if len(outputs) > 1 else {}
    score = round(probabilities.get(label, 0.0), 2)

    return {
        "label": label,
        "score": score,
        "reasons": _reasons(a, b),
    }
