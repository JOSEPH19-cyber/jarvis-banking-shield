"""Définit le stockage SQLite et les transactions qui protègent la cohérence des écritures."""

import sqlite3
from contextlib import closing, contextmanager
from pathlib import Path

from .simulator import generate

SCHEMA = """
CREATE TABLE IF NOT EXISTS approvals (
    id TEXT PRIMARY KEY, run_id TEXT NOT NULL REFERENCES agent_runs(id),
    state TEXT NOT NULL, expires_unix REAL NOT NULL, payload TEXT NOT NULL,
    reviewer TEXT, review_decision TEXT
);
CREATE TABLE IF NOT EXISTS agent_runs (
    id TEXT PRIMARY KEY, status TEXT NOT NULL, mode TEXT NOT NULL, stopped INTEGER NOT NULL DEFAULT 0
);
CREATE UNIQUE INDEX IF NOT EXISTS agent_single_run ON agent_runs(status) WHERE status='running';
CREATE TABLE IF NOT EXISTS agent_events (
    sequence INTEGER PRIMARY KEY AUTOINCREMENT, run_id TEXT NOT NULL REFERENCES agent_runs(id),
    kind TEXT NOT NULL, mode TEXT NOT NULL, payload TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS agent_events_run ON agent_events(run_id, sequence);
CREATE TABLE IF NOT EXISTS shield_runs (
    id TEXT PRIMARY KEY,
    result_json TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS scenarios (
    id TEXT PRIMARY KEY,
    seed INTEGER NOT NULL,
    account_count INTEGER NOT NULL,
    transaction_count INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS accounts (
    scenario_id TEXT REFERENCES scenarios(id),
    id TEXT NOT NULL,
    PRIMARY KEY (scenario_id, id)
);
CREATE TABLE IF NOT EXISTS transactions (
    scenario_id TEXT NOT NULL,
    sequence INTEGER NOT NULL,
    account_id TEXT NOT NULL,
    occurred_at TEXT NOT NULL,
    amount_minor INTEGER NOT NULL CHECK (amount_minor > 0),
    channel TEXT NOT NULL,
    beneficiary_id TEXT NOT NULL,
    PRIMARY KEY (scenario_id, sequence),
    FOREIGN KEY (scenario_id, account_id) REFERENCES accounts(scenario_id, id)
);
CREATE TABLE IF NOT EXISTS analysis_runs (
    id TEXT PRIMARY KEY,
    config_json TEXT NOT NULL,
    model_version TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS detections (
    run_id TEXT NOT NULL REFERENCES analysis_runs(id),
    sequence INTEGER NOT NULL,
    event_id TEXT NOT NULL,
    result_json TEXT NOT NULL,
    PRIMARY KEY (run_id, sequence),
    UNIQUE (run_id, event_id)
);
CREATE TABLE IF NOT EXISTS campaigns (
    run_id TEXT NOT NULL REFERENCES analysis_runs(id),
    campaign_id TEXT NOT NULL,
    result_json TEXT NOT NULL,
    PRIMARY KEY (run_id, campaign_id)
);
"""


@contextmanager
def connect(path: Path):
    """Ouvre une connexion SQLite avec contrôle des clés étrangères et gestion de la transaction."""

    with closing(sqlite3.connect(path)) as database:
        database.row_factory = sqlite3.Row
        database.execute("PRAGMA foreign_keys = ON")
        with database:
            yield database


def initialize(path: Path):
    """Crée les tables et index nécessaires au démarrage."""

    path.parent.mkdir(parents=True, exist_ok=True)
    with connect(path) as database:
        database.executescript(SCHEMA)


def create_scenario(path: Path, seed: int, accounts: int, transactions: int):
    """Enregistre les comptes et transactions du scénario de façon atomique et idempotente."""

    scenario_id = f"v1-{seed}-{accounts}-{transactions}"
    with connect(path) as database:
        inserted = database.execute(
            "INSERT INTO scenarios VALUES (?, ?, ?, ?) ON CONFLICT(id) DO NOTHING",
            (scenario_id, seed, accounts, transactions),
        )
        if inserted.rowcount:
            database.executemany(
                "INSERT INTO accounts VALUES (?, ?)",
                ((scenario_id, f"ACC-{number:05d}") for number in range(1, accounts + 1)),
            )
            database.executemany(
                "INSERT INTO transactions VALUES (?, ?, ?, ?, ?, ?, ?)",
                ((scenario_id, *row) for row in generate(seed, accounts, transactions)),
            )
        return dict(database.execute(
            "SELECT * FROM scenarios WHERE id = ?", (scenario_id,)
        ).fetchone())
