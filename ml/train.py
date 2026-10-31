"""Train the name matcher and report honest results.

Train: pairs.csv split=train (synthetic). Tune: split=val. Final test: test_hand.csv (100 pairs labelled by two
people; disagreements resolved by a written rule). No name in the test set is used for training choices.
Run:  python train.py      -> writes model.json and results.md
"""
import csv
import json
from pathlib import Path

import numpy as np
from sklearn.ensemble import GradientBoostingClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score, classification_report, confusion_matrix, f1_score

from features import FEATURE_NAMES, features, plain, ratio, split_name

HERE = Path(__file__).parent
LABELS = ["same", "probably_same", "different"]


def load_pairs():
    rows = list(csv.DictReader(open(HERE / "data/pairs.csv", encoding="utf-8-sig")))
    return rows


def load_test():
    return list(csv.DictReader(open(HERE / "data/test_hand.csv", encoding="utf-8-sig")))


def xy(rows, a="name_a", b="name_b", y="label"):
    X = np.array([features(r[a], r[b]) for r in rows])
    Y = np.array([LABELS.index(r[y]) for r in rows])
    return X, Y


def exact_baseline(rows, a, b):
    return np.array([0 if plain(r[a]) == plain(r[b]) else 2 for r in rows])


def fuzzy_baseline(rows, a, b, hi=0.92, lo=0.75):
    out = []
    for r in rows:
        x = ratio(" ".join(sorted(plain(r[a]).split())), " ".join(sorted(plain(r[b]).split())))
        out.append(0 if x >= hi else 1 if x >= lo else 2)
    return np.array(out)


def report(name, y, p):
    return {"model": name, "accuracy": round(float(accuracy_score(y, p)), 3),
            "macro_f1": round(float(f1_score(y, p, average="macro")), 3)}


def main():
    pairs = load_pairs()
    train = [r for r in pairs if r["split"] in ("train", "cross_split")]
    val = [r for r in pairs if r["split"] == "val"]
    test = load_test()
    Xtr, ytr = xy(train)
    Xva, yva = xy(val)
    Xte, yte = xy(test, y="final_label")

    # pick C on the validation split only
    best = None
    for C in [0.1, 0.3, 1, 3, 10, 30]:
        m = LogisticRegression(C=C, max_iter=4000, class_weight="balanced").fit(Xtr, ytr)
        f = f1_score(yva, m.predict(Xva), average="macro")
        if not best or f > best[0]:
            best = (f, C)
    lr = LogisticRegression(C=best[1], max_iter=4000, class_weight="balanced").fit(np.vstack([Xtr, Xva]),
                                                                                   np.concatenate([ytr, yva]))
    gb = GradientBoostingClassifier(random_state=7).fit(np.vstack([Xtr, Xva]), np.concatenate([ytr, yva]))

    results = [
        report("Exact match", yte, exact_baseline(test, "name_a", "name_b")),
        report("Plain fuzzy match", yte, fuzzy_baseline(test, "name_a", "name_b")),
        report("Our model (logistic regression)", yte, lr.predict(Xte)),
        report("Gradient boosting (comparison)", yte, gb.predict(Xte)),
    ]
    pred = lr.predict(Xte)
    cm = confusion_matrix(yte, pred, labels=[0, 1, 2]).tolist()
    # the serious mistake: saying "same" when two people are different
    false_same = int(sum(1 for t, p in zip(yte, pred) if t == 2 and p == 0))

    model = {"type": "multinomial_logistic_regression", "labels": LABELS, "features": FEATURE_NAMES,
             "coef": lr.coef_.tolist(), "intercept": lr.intercept_.tolist(), "C": best[1],
             "trained_on": f"{len(train) + len(val)} synthetic pairs (train + val)",
             "test": {"set": "test_hand.csv (100 hand-labelled pairs)", **results[2],
                      "confusion_matrix_rows_true_cols_pred": cm, "labels": LABELS,
                      "different_called_same": false_same}}
    (HERE / "model.json").write_text(json.dumps(model, indent=1), encoding="utf-8")

    wrong = [(r["name_a"], r["name_b"], r["final_label"], LABELS[p]) for r, p, t in zip(test, pred, yte) if p != t]
    lines = ["# Name matcher results", "",
             f"Test set: 100 hand-labelled name pairs (two labellers agreed on 60%, kappa 0.41; the 40 disagreements were resolved by a written rule).",
             f"Training data: {len(train) + len(val)} synthetic pairs from 132 Tamil names. Validation split used only to choose C={best[1]}.", "",
             "| Method | Accuracy | Macro F1 |", "|---|---|---|"]
    lines += [f"| {r['model']} | {r['accuracy']:.0%} | {r['macro_f1']:.2f} |" for r in results]
    lines += ["", f"Different people wrongly called 'same' by our model: {false_same} of {int((yte == 2).sum())}.", "",
              "Confusion matrix (rows = true, columns = predicted; same / probably_same / different):", ""]
    lines += ["    " + str(row) for row in cm]
    lines += ["", "Report:", "```", classification_report(yte, pred, target_names=LABELS, zero_division=0), "```", "",
              "Mistakes on the test set:", ""] + [f"- {a} vs {b}: true {t}, predicted {p}" for a, b, t, p in wrong]
    (HERE / "results.md").write_text("\n".join(lines), encoding="utf-8")
    print("\n".join(lines[:12]))


if __name__ == "__main__":
    main()
