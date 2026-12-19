from dataclasses import replace
from datetime import timedelta

import pytest

from jarvis.analysis import analyze
from jarvis.correlation import correlate
from jarvis.datasets import build_dataset, build_labeled_dataset
from jarvis.detection import Detector
from jarvis.evaluate import evaluate


@pytest.fixture(scope="module")
def experiment():
    data, _, labels = build_labeled_dataset(accounts=180)
    detector = Detector(data.cohorts, data.reference, data.train, data.validation, 42)
    return data, detector, labels


def test_partitions_are_disjoint_chronological_and_reproducible(experiment):
    data, _, _ = experiment
    assert data == build_dataset(accounts=180)
    assert not hasattr(data, "evaluation_labels")
    sets = (data.reference, data.train, data.validation, data.demo, data.evaluation)
    assert len({event.id for events in sets for event in events}) == sum(map(len, sets))
    assert all(first[-1].timestamp < second[0].timestamp for first, second in zip(sets, sets[1:]))


def test_same_amount_scores_differ_and_future_event_has_no_effect(experiment):
    data, detector, _ = experiment
    sample = data.evaluation[0]
    first = replace(sample, id="A", account="ACC-00003", amount_minor=32_000, beneficiary="PUBLIC-00")
    second = replace(first, id="B", account="ACC-00002")
    future = replace(first, id="C", timestamp=first.timestamp + timedelta(seconds=1))
    prior = (*data.reference, *data.train, *data.validation)
    results = list(detector.analyze((first, second, future), prior))
    assert results[0]["score"] != results[1]["score"]
    assert results[0] == next(detector.analyze((first,), prior))
    assert results[0]["profile"] == "compte:ACC-00003:v1"


def test_insufficient_history_uses_cohort():
    data = build_dataset(accounts=15, history=3)
    detector = Detector(data.cohorts, data.reference, data.train, data.validation, 42)
    assert next(detector.analyze(data.demo, data.reference))["profile"].startswith("cohorte:")


def test_detected_campaign_benign_overlap_and_reproducible_scores(experiment):
    data, detector, labels = experiment
    args = (data.reference, data.train, data.validation, data.evaluation)
    detections, campaigns = analyze(detector, *args)
    other = Detector(data.cohorts, data.reference, data.train, data.validation, 42)
    assert (detections, campaigns) == analyze(other, *args)
    assert any(len(campaign["accounts"]) >= 3 and
               all(labels[row["event_id"]] == "coordinated" for row in campaign["chronology"])
               for campaign in campaigns)
    assert all(campaign["beneficiary_id"] != "PUBLIC-00" for campaign in campaigns)
    unusual_legitimate = [row for row in detections
                          if labels[row["event_id"]] == "legitimate" and row["beneficiary_id"] == "SHARED-17"]
    assert unusual_legitimate
    assert all(row["incident_status"] != "campaign_candidate" for row in unusual_legitimate)
    assert any(not row["suspect"] for row in unusual_legitimate)
    assert all("sans verdict de fraude" in row["explanation"] for row in detections)
    metrics = evaluate(detections, labels)
    assert metrics["tp"] and metrics["tn"]


def test_common_beneficiary_and_single_account_do_not_form_a_campaign(experiment):
    data, _, _ = experiment
    timestamp = data.evaluation[0].timestamp.isoformat()
    rows = [{"event_id": str(i), "account_id": f"ACC-{i:05d}", "occurred_at": timestamp,
             "beneficiary_id": "PUBLIC-00", "suspect": True} for i in range(1, 4)]
    assert correlate(rows, data.reference) == []
    for row in rows:
        row["beneficiary_id"] = "NEW"
        row["account_id"] = "ACC-00001"
    assert correlate(rows, data.reference) == []
