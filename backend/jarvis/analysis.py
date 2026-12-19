"""Relie la détection et la corrélation à la persistance des analyses de démonstration."""

import json
from collections import Counter
from hashlib import sha256

from .correlation import MAX_BENEFICIARY_SHARE, correlate
from .datasets import build_dataset
from .detection import Detector, MODEL_VERSION
from .store import connect


def analyze(detector, reference, train, validation, events):
    """Calcule les anomalies et rattache les observations à leurs campagnes candidates."""

    prior = (*reference, *train, *validation)
    detections = list(detector.analyze(events, prior))
    campaigns = correlate(detections, reference)
    linked = {relation["event_id"] for item in campaigns for relation in item["relations"]}
    counts = Counter(event.beneficiary for event in reference)
    for row in detections:
        if row["event_id"] in linked:
            row["incident_status"] = "campaign_candidate"
        elif row["suspect"] and counts[row["beneficiary_id"]] / max(1, len(reference)) > MAX_BENEFICIARY_SHARE:
            row["incident_status"] = "anomaly_with_common_beneficiary"
        elif row["suspect"]:
            row["incident_status"] = "uncorrelated_anomaly"
        else:
            row["incident_status"] = "below_threshold"
    return detections, campaigns


def run_demo(path, config):
    """Calcule ou retrouve l’analyse de démonstration identifiée par sa configuration."""

    serialized = json.dumps(config, sort_keys=True)
    run_id = sha256(f"dataset-v1:{MODEL_VERSION}:{serialized}".encode()).hexdigest()
    with connect(path) as database:
        if database.execute("SELECT id FROM analysis_runs WHERE id = ?", (run_id,)).fetchone():
            return run_id
    dataset = build_dataset(**config)
    cohorts, reference, train, validation = dataset.cohorts, dataset.reference, dataset.train, dataset.validation
    detector = Detector(cohorts, reference, train, validation, config["seed"])
    detections, campaigns = analyze(detector, reference, train, validation, dataset.demo)
    with connect(path) as database:
        inserted = database.execute(
            "INSERT INTO analysis_runs VALUES (?, ?, ?) ON CONFLICT(id) DO NOTHING",
            (run_id, serialized, MODEL_VERSION),
        )
        if inserted.rowcount:
            database.executemany(
                "INSERT INTO detections VALUES (?, ?, ?, ?)",
                ((run_id, index, row["event_id"], json.dumps(row, ensure_ascii=False))
                 for index, row in enumerate(detections, start=1)),
            )
            database.executemany(
                "INSERT INTO campaigns VALUES (?, ?, ?)",
                ((run_id, row["campaign_id"], json.dumps(row, ensure_ascii=False)) for row in campaigns),
            )
    return run_id
