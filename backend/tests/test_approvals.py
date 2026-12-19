from concurrent.futures import ThreadPoolExecutor
from time import monotonic, sleep

from fastapi.testclient import TestClient

from jarvis.api import create_app
from jarvis.store import connect


def test_soc_replay_pauses_and_rechecks_policy(tmp_path, monkeypatch):
    token = "local-soc-test-token-with-enough-length"
    monkeypatch.setenv("JARVIS_SOC_TOKEN", token)
    path = tmp_path / "approval.sqlite3"
    with TestClient(create_app(path)) as client, ThreadPoolExecutor(max_workers=1) as executor:
        running = executor.submit(client.post, "/agent/runs", json={"human_review": True})
        deadline = monotonic() + 35
        pending = None
        while monotonic() < deadline and not running.done():
            with connect(path) as db:
                pending = db.execute("SELECT id,run_id FROM approvals WHERE state='pending'").fetchone()
            if pending:
                break
            sleep(.1)
        assert pending
        url = f"/agent/runs/{pending['run_id']}/approvals/{pending['id']}"
        assert client.post(f"{url}/approve").status_code == 401
        headers = {"Authorization": f"Bearer {token}"}
        assert client.post(f"{url}/approve", headers=headers).status_code == 200
        assert client.post(f"{url}/approve", headers=headers).status_code == 200
        assert client.post(f"{url}/refuse", headers=headers).status_code == 409
        assert running.result(timeout=30).status_code == 202
        events = client.get(f"/agent/runs/{pending['run_id']}/events?kind=approval").json()
        assert [event["payload"]["state"] for event in events] == ["pending", "approved", "executed"]
        transaction = events[-1]["payload"]["transaction_id"]
        reports = client.get(f"/agent/runs/{pending['run_id']}/events?kind=report").json()
        facts = next(report["payload"]["facts"] for report in reports if report["payload"]["facts"]["approvals"])
        assert facts["approvals"][0]["transaction_id"] == transaction
        assert any(row["transaction_id"] == transaction and row["status"] == "applied"
                   for row in facts["decisions"])
        assert any(row["evidence"]["event_id"] == transaction and row["result"] == "suspended"
                   for row in facts["outcomes"])


def test_account_pages_and_approval_configuration(tmp_path, monkeypatch):
    monkeypatch.delenv("JARVIS_SOC_TOKEN", raising=False)
    with TestClient(create_app(tmp_path / "pages.sqlite3")) as client:
        scenario = client.post("/scenarios", json={"account_count": 3}).json()["id"]
        url = f"/scenarios/{scenario}/accounts"
        assert client.get(url, params={"limit": 2}).json() == [
            {"account_id": "ACC-00001"}, {"account_id": "ACC-00002"}]
        assert client.get(url, params={"after": "ACC-00002"}).json() == [{"account_id": "ACC-00003"}]
        assert client.post("/agent/runs", json={"human_review": True}).status_code == 503


def test_confirmation_cannot_override_policy_and_expiry(tmp_path, monkeypatch):
    from datetime import datetime, timezone

    from jarvis import approvals
    from jarvis.agent import Agent
    from jarvis.shield import Policies
    from jarvis.store import initialize

    path = tmp_path / "review.sqlite3"
    initialize(path)
    with connect(path) as db:
        db.execute("INSERT INTO agent_runs VALUES ('run','running','fallback',0)")
    agent = Agent(path, "run", "fallback")
    now = datetime.now(timezone.utc)
    row = {"event_id": "TX-1", "account_id": "ACC-00001", "occurred_at": now, "score": 1,
           "beneficiary_id": "B", "device_id": "D", "amount_minor": 100}

    def approve_during_wait(_):
        with connect(path) as db:
            db.execute("UPDATE approvals SET state='approved',reviewer='soc_local' WHERE state='pending'")

    monkeypatch.setattr(approvals, "sleep", approve_during_wait)
    assert approvals.review(agent, row, [row], "campaign", Policies()) is False
    monkeypatch.setattr(approvals, "TTL", 0)
    assert approvals.review(agent, row | {"event_id": "TX-2"}, [], "campaign", Policies()) is False
    with connect(path) as db:
        states = {item[0] for item in db.execute("SELECT state FROM approvals")}
    assert states == {"execution_failed", "expired"}
