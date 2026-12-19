from datetime import timedelta

import pytest
from fastapi.testclient import TestClient

from jarvis.api import create_app
from jarvis.shield import Policies, graph_at, replay
from jarvis.shield_scenario import inputs


CONFIG = dict(seed=42, accounts=1000, history=36, per_split=4, live_per_account=2)


@pytest.fixture(scope="module")
def demo():
    observations, reference, accounts, verification, truth = inputs(CONFIG)
    result = replay(observations, reference, accounts, verification, proactive=True)
    return result, truth


def test_graph_and_exposure_only_use_observed_events(demo):
    result, _ = demo
    campaign = result["campaigns"][0]
    identity, at = campaign["campaign_id"], campaign["confirmed_at"]
    assert graph_at(result, identity, at - timedelta(seconds=1)) is None
    current = graph_at(result, identity, at)
    final = graph_at(result, identity, result["end"])
    assert len(current["relations"]) < len(final["relations"])
    assert {node["type"] for node in current["nodes"]} == {
        "account", "campaign", "transaction", "beneficiary", "device"
    }
    node_ids = {node["id"] for node in current["nodes"]}
    assert all(row["source"] in node_ids and row["destination"] in node_ids
               and row["evidence"]["occurred_at"] <= row["observed_at"] <= at
               for row in current["relations"])
    assert len({row["id"] for row in current["relations"]}) == len(current["relations"])
    assessment = next(row for row in result["exposures"] if row["status"] == "exposed" and row["level"] == "high")
    assert {item["family"] for item in assessment["contributions"]} == {"device", "beneficiary"}
    assert all(item["account_evidence"]["occurred_at"] < assessment["evaluated_at"]
               and item["campaign_evidence"]["occurred_at"] <= assessment["evaluated_at"]
               for item in assessment["contributions"])
    assert 0 < assessment["index"] < 1


def test_protection_reaches_later_attempt_and_legitimate_traffic_continues(demo):
    result, truth = demo
    outcomes = {row["evidence"]["event_id"]: row for row in result["outcomes"]}
    attempt = outcomes["shield-after-0"]
    account = attempt["evidence"]["account_id"]
    applied = next(row for row in result["decisions"] if row["account_id"] == account
                   and row["action"] == "challenge" and row["status"] == "applied")
    first_incident = min(row["evidence"]["occurred_at"] for row in result["outcomes"]
                         if row["evidence"]["account_id"] == account and truth[row["evidence"]["event_id"]] != "legitimate")
    assert applied["occurred_at"] < first_incident < applied["expires_at"]
    assert attempt["result"] == "challenge_failed"
    assert outcomes["shield-after-5"]["result"] == "completed"
    assert outcomes["shield-after-5"]["action"] == "monitor"
    assert outcomes["shield-after-6"]["action"] == "normal"
    assert outcomes["shield-after-6"]["result"] == "completed"
    assert any(row["status"] == "expired" and row["occurred_at"] == row["expires_at"]
               for row in result["decisions"])
    assert any(row["status"] == "released" for row in result["decisions"])
    assert any(row["status"] == "denied" and row["actor"] == "simulation_probe" for row in result["decisions"])


def test_correlation_requires_an_independent_family(demo):
    result, _ = demo
    evidence_ids = result["campaigns"][0]["evidence_ids"]
    rows = [(row["evidence"] | {"device_id": f"PRIVATE-{row['evidence']['account_id']}"}, True)
            for row in result["outcomes"] if row["evidence"]["event_id"] in evidence_ids]
    assert not replay(rows, [], [], {}, proactive=True)["campaigns"]


def test_policy_denies_targeted_suspension_without_transactional_proof_and_is_idempotent(demo):
    result, _ = demo
    row = next(item["evidence"] for item in result["outcomes"] if item["action"] == "suspend")
    now, account = row["occurred_at"], row["account_id"]
    policy = Policies()
    args = (account, "campaign", now, "critical", [row])
    blocked = policy.request(*args, transaction=row, critical=True)
    assert blocked["status"] == "denied"
    assert policy.request(*args, transaction=row, critical=True) == blocked
    future = row | {"occurred_at": now + timedelta(minutes=1)}
    assert policy.request(account, "campaign", now, "high", [future])["status"] == "denied"
    assert len(policy.journal) == 2


def test_shield_api_persistence_and_cors(tmp_path):
    path = tmp_path / "shield.sqlite3"
    with TestClient(create_app(path)) as client:
        allowed = {"Origin": "http://localhost:5173", "Access-Control-Request-Method": "POST"}
        assert client.options("/shield/runs", headers=allowed).headers["access-control-allow-origin"] == "http://localhost:5173"
        assert client.options("/shield/runs", headers=allowed | {"Origin": "http://example.com"}).status_code == 400
        response = client.post("/shield/runs", json=CONFIG)
        assert response.status_code == 200
        assert client.post("/shield/runs", json=CONFIG).json() == response.json()
        url = f"/shield/runs/{response.json()['run_id']}"
        campaign = client.get(f"{url}/campaigns").json()["campaigns"][0]
    with TestClient(create_app(path)) as client:
        path_base = f"{url}/campaigns/{campaign['campaign_id']}"
        assert client.get(f"{path_base}/graph").json()["relations"]
        assert client.get(f"{path_base}/exposures", params={"status": "exposed"}).json()
        assert client.get(f"{url}/decisions").json()
        assert client.get(f"{url}/outcomes", params={"limit": 1}).json()
        assert client.get(f"{path_base}/graph", params={"at": "2025-05-01T00:00:00Z"}).status_code == 404
        assert client.get(f"{path_base}/graph", params={"at": "2025-05-01T00:00:00"}).status_code == 422


def test_soc_authorization_is_rechecked_instead_of_reusing_the_denial(demo):
    result, _ = demo
    row = next(item["evidence"] for item in result["outcomes"] if item["action"] == "suspend")
    supporting = row | {"event_id": "other-account-proof", "account_id": "ACC-99999"}
    policy = Policies()
    now, account = row["occurred_at"], row["account_id"]
    denied = policy.request(account, "campaign", now, "critical", [row, supporting], transaction=row)
    approved = policy.request(account, "campaign", now, "critical", [row, supporting],
                              transaction=row, critical=True)
    retried = policy.request(account, "campaign", now, "critical", [supporting, row],
                             transaction=row, critical=True)
    assert denied["status"] == "denied" and denied["reason"] == "Approbation SOC requise"
    assert approved["status"] == "applied" and retried == approved
    assert len(policy.journal) == 2
