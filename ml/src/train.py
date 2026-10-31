"""Train and evaluate the Tamil name-variant matcher.

Run from the ml/ directory:
    .venv\Scripts\python.exe src\train.py

The test set is evaluated only when every final_label is present and valid.
No test labels are used for tuning or model selection.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
from sklearn.ensemble import GradientBoostingClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import (
    confusion_matrix,
    f1_score,
    precision_score,
    recall_score,
)
from sklearn.preprocessing import LabelEncoder

try:
    from skl2onnx import convert_sklearn
    from skl2onnx.common.data_types import FloatTensorType
except ImportError as exc:
    raise SystemExit(
        "Missing skl2onnx. Install requirements from ml/requirements.txt first."
    ) from exc

# Support both `python src/train.py` and importing as `src.train`.
HERE = Path(__file__).resolve().parent
ML_DIR = HERE.parent
REPO_DIR = ML_DIR.parent
sys.path.insert(0, str(HERE))
from features import FEATURE_NAMES, features, parse, to_latin  # noqa: E402

DATA_DIR = ML_DIR / "data"
MODELS_DIR = ML_DIR / "models"
RESULTS_DIR = ML_DIR / "results"
LABELS = ["same", "probably_same", "different"]


def _require_columns(frame: pd.DataFrame, required: set[str], filename: str) -> None:
    missing = sorted(required - set(frame.columns))
    if missing:
        raise ValueError(f"{filename} is missing required columns: {missing}")


def _pair_features(frame: pd.DataFrame) -> np.ndarray:
    # Deliberately use only name_a/name_b. The "how" column is never read.
    rows = [features(str(a or ""), str(b or ""))
            for a, b in zip(frame["name_a"], frame["name_b"])]
    return np.asarray(rows, dtype=np.float32)


def _clean_latin(value: str) -> str:
    cleaned, _, _ = parse(value)
    return cleaned


def _exact_predictions(frame: pd.DataFrame) -> list[str]:
    output = []
    for a, b in zip(frame["name_a"], frame["name_b"]):
        output.append("same" if _clean_latin(str(a or "")) ==
                      _clean_latin(str(b or "")) else "different")
    return output


def _fuzzy_scores(frame: pd.DataFrame) -> np.ndarray:
    from rapidfuzz import fuzz

    return np.asarray([
        fuzz.token_sort_ratio(_clean_latin(str(a or "")),
                              _clean_latin(str(b or ""))) / 100.0
        for a, b in zip(frame["name_a"], frame["name_b"])
    ], dtype=float)


def _threshold_predictions(scores: np.ndarray, t1: float, t2: float) -> list[str]:
    return [
        "same" if score >= t1 else
        "probably_same" if score >= t2 else
        "different"
        for score in scores
    ]


def _select_fuzzy_thresholds(y_val: list[str], scores: np.ndarray):
    # Search thresholds only on validation data. t1 must be >= t2.
    candidates = np.arange(0.50, 1.001, 0.01)
    best = None
    for t2 in candidates:
        for t1 in candidates[candidates >= t2]:
            pred = _threshold_predictions(scores, float(t1), float(t2))
            macro_f1 = f1_score(y_val, pred, labels=LABELS,
                                average="macro", zero_division=0)
            candidate = (macro_f1, float(t1), float(t2))
            if best is None or candidate[0] > best[0]:
                best = candidate
    return best[1], best[2], best[0]


def _metrics(y_true: list[str], y_pred: list[str]) -> dict:
    positives = {"same", "probably_same"}
    positive_total = sum(label in positives for label in y_true)
    false_different = sum(
        true in positives and pred == "different"
        for true, pred in zip(y_true, y_pred)
    )
    return {
        "macro_precision": float(precision_score(
            y_true, y_pred, labels=LABELS, average="macro", zero_division=0)),
        "macro_recall": float(recall_score(
            y_true, y_pred, labels=LABELS, average="macro", zero_division=0)),
        "macro_f1": float(f1_score(
            y_true, y_pred, labels=LABELS, average="macro", zero_division=0)),
        "per_class_f1": {
            label: float(f1_score(y_true, y_pred, labels=[label],
                                  average="macro", zero_division=0))
            for label in LABELS
        },
        "false_different_rate": (
            float(false_different / positive_total) if positive_total else None
        ),
    }


def _save_confusion(name: str, y_true: list[str], y_pred: list[str]) -> None:
    matrix = confusion_matrix(y_true, y_pred, labels=LABELS)
    fig, ax = plt.subplots(figsize=(6, 5))
    image = ax.imshow(matrix, interpolation="nearest")
    fig.colorbar(image, ax=ax)
    ax.set(
        xticks=np.arange(len(LABELS)),
        yticks=np.arange(len(LABELS)),
        xticklabels=LABELS,
        yticklabels=LABELS,
        xlabel="Predicted label",
        ylabel="True label",
        title=f"Confusion matrix — {name}",
    )
    plt.setp(ax.get_xticklabels(), rotation=25, ha="right")
    for i in range(matrix.shape[0]):
        for j in range(matrix.shape[1]):
            ax.text(j, i, str(matrix[i, j]), ha="center", va="center")
    fig.tight_layout()
    fig.savefig(RESULTS_DIR / f"confusion_{name}.png", dpi=160)
    plt.close(fig)


def main() -> None:
    MODELS_DIR.mkdir(parents=True, exist_ok=True)
    RESULTS_DIR.mkdir(parents=True, exist_ok=True)

    pairs_path = DATA_DIR / "pairs.csv"
    test_path = DATA_DIR / "test_hand.csv"
    if not pairs_path.exists():
        raise FileNotFoundError(f"Dataset not found: {pairs_path}")
    if not test_path.exists():
        raise FileNotFoundError(f"Dataset not found: {test_path}")

    pairs = pd.read_csv(pairs_path)
    _require_columns(pairs, {"name_a", "name_b", "label", "split"}, "pairs.csv")
    train = pairs.loc[pairs["split"] == "train"].copy()
    val = pairs.loc[pairs["split"] == "val"].copy()
    if train.empty or val.empty:
        raise ValueError("Both train and val splits must contain rows.")
    invalid = sorted((set(train["label"].dropna()) | set(val["label"].dropna())) - set(LABELS))
    if invalid:
        raise ValueError(f"Unexpected labels in train/val: {invalid}")

    X_train = _pair_features(train)
    X_val = _pair_features(val)
    y_train = train["label"].astype(str).tolist()
    y_val = val["label"].astype(str).tolist()

    # Baseline threshold selection is performed on validation only.
    val_scores = _fuzzy_scores(val)
    fuzzy_t1, fuzzy_t2, fuzzy_val_f1 = _select_fuzzy_thresholds(y_val, val_scores)
    fuzzy_val_pred = _threshold_predictions(val_scores, fuzzy_t1, fuzzy_t2)
    exact_val_pred = _exact_predictions(val)

    encoder = LabelEncoder()
    encoder.fit(LABELS)
    y_train_encoded = encoder.transform(y_train)

    candidates = {
        "logistic_regression": LogisticRegression(max_iter=1000),
        "gradient_boosting": GradientBoostingClassifier(),
    }
    trained = {}
    validation_f1 = {}
    for name, estimator in candidates.items():
        estimator.fit(X_train, y_train_encoded)
        predicted_encoded = estimator.predict(X_val)
        predicted = encoder.inverse_transform(predicted_encoded.astype(int)).tolist()
        trained[name] = estimator
        validation_f1[name] = float(f1_score(
            y_val, predicted, labels=LABELS, average="macro", zero_division=0))

    selected_name = max(validation_f1, key=validation_f1.get)
    selected_model = trained[selected_name]

    # Export the selected sklearn estimator. Its output classes are encoded ints;
    # meta.json records the mapping back to the required string labels.
    onnx_model = convert_sklearn(
        selected_model,
        initial_types=[("features", FloatTensorType([None, len(FEATURE_NAMES)]))],
        target_opset=17,
    )
    (MODELS_DIR / "matcher.onnx").write_bytes(onnx_model.SerializeToString())

    metadata = {
        "selected_model": selected_name,
        "classes": [str(x) for x in encoder.classes_],
        "feature_names": FEATURE_NAMES,
        "fuzzy_threshold_same": fuzzy_t1,
        "fuzzy_threshold_probably_same": fuzzy_t2,
        "validation_macro_f1": validation_f1,
        "fuzzy_validation_macro_f1": fuzzy_val_f1,
        "train_rows": int(len(train)),
        "validation_rows": int(len(val)),
        "cross_split_rows_ignored": int((pairs["split"] == "cross_split").sum()),
    }
    (MODELS_DIR / "meta.json").write_text(
        json.dumps(metadata, indent=2), encoding="utf-8"
    )

    # The held-out hand-labelled test set is evaluated once, only if complete.
    test = pd.read_csv(test_path)
    _require_columns(test, {"name_a", "name_b", "final_label"}, "test_hand.csv")
    final = test["final_label"]
    complete = final.notna().all() and final.astype(str).isin(LABELS).all()

    if not complete:
        missing_count = int(final.isna().sum())
        invalid_labels = sorted(set(final.dropna().astype(str)) - set(LABELS))
        print("TRAINING AND ONNX EXPORT COMPLETED.")
        print(f"Selected model: {selected_name}")
        print(f"Validation macro F1: {validation_f1[selected_name]:.12f}")
        print(f"Test evaluation NOT run: final_label is incomplete or invalid.")
        print(f"Missing final_label rows: {missing_count}")
        print(f"Invalid final_label values: {invalid_labels}")
        print("Complete final_label before running test evaluation.")
        return

    # One and only one evaluation pass on test_hand.csv.
    y_test = final.astype(str).tolist()
    X_test = _pair_features(test)
    exact_pred = _exact_predictions(test)
    fuzzy_pred = _threshold_predictions(_fuzzy_scores(test), fuzzy_t1, fuzzy_t2)

    import onnxruntime as ort
    session = ort.InferenceSession(
        str(MODELS_DIR / "matcher.onnx"),
        providers=["CPUExecutionProvider"],
    )
    input_name = session.get_inputs()[0].name
    outputs = session.run(None, {input_name: X_test.astype(np.float32)})
    # skl2onnx classifier output[0] contains encoded class labels.
    model_pred_encoded = np.asarray(outputs[0]).reshape(-1).astype(int)
    model_pred = encoder.inverse_transform(model_pred_encoded).tolist()

    predictions = {
        "exact": exact_pred,
        "fuzzy": fuzzy_pred,
        "model": model_pred,
    }
    all_metrics = {}
    for method, pred in predictions.items():
        all_metrics[method] = _metrics(y_test, pred)
        _save_confusion(method, y_test, pred)

    (RESULTS_DIR / "metrics.json").write_text(
        json.dumps(all_metrics, indent=2), encoding="utf-8"
    )
    table_lines = [
        "| Method | Precision | Recall | Macro F1 | False \"different\" rate |",
        "|---|---:|---:|---:|---:|",
    ]
    for method, values in all_metrics.items():
        table_lines.append(
            f"| {method} | {values['macro_precision']:.12f} "
            f"| {values['macro_recall']:.12f} | {values['macro_f1']:.12f} "
            f"| {values['false_different_rate']:.12f} |"
        )
    (RESULTS_DIR / "table.md").write_text(
        "\n".join(table_lines) + "\n", encoding="utf-8"
    )

    wrong_indices = [
        i for i, (truth, prediction) in enumerate(zip(y_test, model_pred))
        if truth != prediction
    ]
    print(f"Selected model: {selected_name}")
    print("10 model errors (or fewer if fewer than 10):")
    for i in wrong_indices[:10]:
        print({
            "name_a": test.iloc[i]["name_a"],
            "name_b": test.iloc[i]["name_b"],
            "true": y_test[i],
            "predicted": model_pred[i],
        })
    print(f"Test evaluation complete for {len(y_test)} labelled rows.")
    print(f"Results: {RESULTS_DIR}")


if __name__ == "__main__":
    main()
