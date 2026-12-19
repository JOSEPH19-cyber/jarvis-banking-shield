"""Mesure la détection en rapprochant les prédictions des étiquettes réservées."""

import argparse
import json

from .analysis import analyze
from .datasets import build_labeled_dataset
from .detection import Detector, MODEL_VERSION


def evaluate(detections, labels):
    """Calcule les effectifs et taux de détection après rapprochement avec les étiquettes."""

    tp = fp = tn = fn = 0
    for row in detections:
        actual = labels[row["event_id"]] != "legitimate"
        predicted = row["suspect"]
        tp += predicted and actual
        fp += predicted and not actual
        tn += not predicted and not actual
        fn += not predicted and actual

    def ratio(numerator, denominator):
        return numerator / denominator if denominator else None

    return {"tp": tp, "fp": fp, "tn": tn, "fn": fn, "precision": ratio(tp, tp + fp),
            "recall": ratio(tp, tp + fn), "false_positive_rate": ratio(fp, fp + tn)}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--accounts", type=int, default=1000)
    parser.add_argument("--history", type=int, default=36)
    parser.add_argument("--per-split", type=int, default=4)
    parser.add_argument("--live-per-account", type=int, default=2)
    config = vars(parser.parse_args())
    limits = {"seed": (0, 2**32 - 1), "accounts": (1, 3000), "history": (1, 90),
              "per_split": (1, 16), "live_per_account": (1, 20)}
    for name, (lower, upper) in limits.items():
        if not lower <= config[name] <= upper:
            parser.error(f"{name}: expected a value from {lower} to {upper}")
    dataset, _, labels = build_labeled_dataset(**config)
    reference, train, validation = dataset.reference, dataset.train, dataset.validation
    detector = Detector(dataset.cohorts, reference, train, validation, config["seed"])
    detections, campaigns = analyze(detector, reference, train, validation, dataset.evaluation)
    print(json.dumps({"config": config, "model": MODEL_VERSION, "threshold": detector.threshold,
                      "metrics": evaluate(detections, labels),
                      "candidate_campaigns": len(campaigns)}, indent=2))


if __name__ == "__main__":
    main()
