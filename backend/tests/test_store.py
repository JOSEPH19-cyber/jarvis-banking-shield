import sqlite3

import pytest

from jarvis.simulator import generate
from jarvis.store import connect, create_scenario, initialize


def test_replay_is_reproducible_and_seed_sensitive():
    events = list(generate(42, 3, 12))
    assert events == list(generate(42, 3, 12))
    assert events != list(generate(43, 3, 12))
    assert [row[0] for row in events] == list(range(1, 13))


def test_scenario_persists_and_duplicate_creation_is_idempotent(tmp_path):
    path = tmp_path / "bank.sqlite3"
    initialize(path)
    first = create_scenario(path, 42, 1000, 2000)
    initialize(path)
    assert create_scenario(path, 42, 1000, 2000) == first
    with connect(path) as database:
        assert database.execute("SELECT count(*) FROM accounts").fetchone()[0] == 1000
        assert database.execute("SELECT count(*) FROM transactions").fetchone()[0] == 2000
        assert database.execute("PRAGMA foreign_key_check").fetchall() == []


def test_failed_scenario_is_rolled_back(tmp_path, monkeypatch):
    path = tmp_path / "bank.sqlite3"
    initialize(path)

    def invalid_events(*args):
        yield (1, "UNKNOWN", "2026-01-01", 100, "web", "BEN-01")

    monkeypatch.setattr("jarvis.store.generate", invalid_events)
    with pytest.raises(sqlite3.IntegrityError):
        create_scenario(path, 42, 5, 1)
    with connect(path) as database:
        assert database.execute("SELECT count(*) FROM scenarios").fetchone()[0] == 0
        assert database.execute("SELECT count(*) FROM accounts").fetchone()[0] == 0
