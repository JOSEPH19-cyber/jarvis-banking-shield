import pytest
from fastapi.testclient import TestClient

from jarvis.api import create_app


@pytest.fixture
def client(tmp_path):
    with TestClient(create_app(tmp_path / "demo.sqlite3")) as test_client:
        yield test_client


def test_health_and_input_validation(client):
    assert client.get("/health").json() == {"status": "ok", "mode": "simulation"}
    for payload in ({"account_count": 0}, {"seed": "42"}, {"extra": True}):
        assert client.post("/scenarios", json=payload).status_code == 422
    assert client.get("/scenarios/missing/stream").status_code == 404


def test_replay_and_resume(client):
    scenario = client.post("/scenarios", json={"account_count": 3, "transaction_count": 4})
    assert scenario.status_code == 200
    url = f"/scenarios/{scenario.json()['id']}"
    page = client.get(f"{url}/transactions", params={"after": 1, "limit": 2})
    assert [row["sequence"] for row in page.json()] == [2, 3]
    replay = client.get(f"{url}/stream?interval_ms=0", headers={"Last-Event-ID": "2"})
    assert replay.headers["content-type"].startswith("text/event-stream")
    assert [line for line in replay.text.splitlines() if line.startswith("id:")] == ["id: 3", "id: 4"]
    assert "event: complete" in replay.text
    assert client.get(f"{url}/stream", headers={"Last-Event-ID": "-1"}).status_code == 422


def test_demo_results_can_be_read_after_restart(tmp_path):
    path = tmp_path / "analysis.sqlite3"
    with TestClient(create_app(path)) as first:
        config = {"accounts": 45}
        created = first.post("/analyses", json=config)
        assert created.status_code == 200
        run_id = created.json()["run_id"]
        assert first.post("/analyses", json=config).json() == created.json()
        assert first.post("/analyses", json={"labels": {}}).status_code == 422
    with TestClient(create_app(path)) as second:
        url = f"/analyses/{run_id}"
        assert second.get(url).json()["partition"] == "demo"
        row = second.get(f"{url}/detections?limit=1").json()[0]
        detail = second.get(f"{url}/detections/{row['event_id']}").json()
        assert detail["factors"] and detail["model_version"] and detail["explanation"]
        assert "label" not in detail
        assert second.get(f"{url}/campaigns").status_code == 200
        assert second.get("/analyses/inconnue").status_code == 404
