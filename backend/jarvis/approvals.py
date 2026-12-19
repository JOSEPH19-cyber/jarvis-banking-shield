"""Gère l’arbitrage SOC et la revérification des suspensions simulées."""

import json
import os
from datetime import datetime
from hmac import compare_digest
from time import sleep, time
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel

from .shield import identifier
from .shield_api import Evidence
from .store import connect

TTL = 60
bearer = HTTPBearer(auto_error=False)


class Approval(BaseModel):
    id: str
    run_id: str
    state: Literal["pending", "approved", "refused", "expired", "executed", "execution_failed"]
    expires_unix: float
    account_id: str
    transaction_id: str
    reason: str
    expected_effect: str
    duration_seconds: int
    evidence: list[Evidence]
    reviewer: str | None


def require_soc(credentials: HTTPAuthorizationCredentials | None = Depends(bearer)):
    token = os.getenv("JARVIS_SOC_TOKEN", "")
    if len(token) < 24:
        raise HTTPException(503, "Jeton SOC local absent ou trop court")
    if credentials is None or not compare_digest(credentials.credentials.encode(), token.encode()):
        raise HTTPException(401, "Authentification SOC requise", headers={"WWW-Authenticate": "Bearer"})


def public(row):
    fields = dict(row)
    details = json.loads(fields.pop("payload"))
    fields.pop("review_decision")
    return fields | details


def expire(db, run_id):
    """Fait expirer les demandes dont l’échéance murale est atteinte."""

    db.execute("UPDATE approvals SET state='expired' WHERE run_id=? AND state IN ('pending','approved') AND expires_unix<=?",
               (run_id, time()))


def routes(path):
    """Construit les routes locales de consultation et de décision SOC."""

    router = APIRouter(prefix="/agent/runs/{run_id}/approvals", tags=["Contrôle SOC"])

    @router.get("", response_model=list[Approval])
    def requests(run_id: str):
        with connect(path) as db:
            if not db.execute("SELECT 1 FROM agent_runs WHERE id=?", (run_id,)).fetchone():
                raise HTTPException(404, "Rejeu inconnu")
            expire(db, run_id)
            return [public(row) for row in db.execute("SELECT * FROM approvals WHERE run_id=? ORDER BY expires_unix,id",
                                                       (run_id,))]

    @router.post("/{approval_id}/{decision}", response_model=Approval, dependencies=[Depends(require_soc)])
    def decide(run_id: str, approval_id: str, decision: Literal["approve", "refuse"]):
        target = "approved" if decision == "approve" else "refused"
        with connect(path) as db:
            expire(db, run_id)
            db.execute("""UPDATE approvals SET state=?,reviewer='soc_local',review_decision=?
                          WHERE id=? AND run_id=? AND state='pending' AND expires_unix>?
                          AND EXISTS (SELECT 1 FROM agent_runs WHERE id=? AND status='running' AND stopped=0)""",
                       (target, target, approval_id, run_id, time(), run_id))
            row = db.execute("SELECT * FROM approvals WHERE id=? AND run_id=?", (approval_id, run_id)).fetchone()
        if row is None:
            raise HTTPException(404, "Demande inconnue")
        if row["review_decision"] != target:
            raise HTTPException(409, "Demande indisponible ou déjà arbitrée")
        return public(row)

    return router


def review(agent, row, evidence, campaign_id, policies):
    """Attend une décision SOC bornée dans le temps, puis revérifie la politique avant exécution."""

    key = identifier(agent.run_id, row["event_id"], "soc")
    payload = {"account_id": row["account_id"], "transaction_id": row["event_id"],
               "reason": "Anomalie critique et corroboration appareil/bénéficiaire",
               "expected_effect": "Suspension simulée de cette transaction uniquement",
               "duration_seconds": 0, "evidence": evidence}
    with connect(agent.path) as db:
        db.execute("INSERT OR IGNORE INTO approvals(id,run_id,state,expires_unix,payload) VALUES (?,?,'pending',?,?)",
                   (key, agent.run_id, time() + TTL, json.dumps(payload, default=datetime.isoformat)))
        request = db.execute("SELECT * FROM approvals WHERE id=?", (key,)).fetchone()
    agent.emit("approval", public(request))
    while True:
        with connect(agent.path) as db:
            expire(db, agent.run_id)
            request = db.execute("SELECT * FROM approvals WHERE id=?", (key,)).fetchone()
            if agent.stopped() and request["state"] in ("pending", "approved"):
                db.execute("UPDATE approvals SET state='expired' WHERE id=?", (key,))
                request = db.execute("SELECT * FROM approvals WHERE id=?", (key,)).fetchone()
        if request["state"] != "pending":
            break
        sleep(.15)
    if request["state"] != "approved":
        agent.emit("approval", public(request))
        return False
    agent.emit("approval", public(request))
    with connect(agent.path) as db:
        # La transaction SQLite sérialise la vérification finale avec l’arrêt et l’expiration.
        db.execute("BEGIN IMMEDIATE")
        expire(db, agent.run_id)
        current = db.execute("SELECT state FROM approvals WHERE id=?", (key,)).fetchone()[0]
        if current != "approved" or agent.stopped():
            db.execute("UPDATE approvals SET state='expired' WHERE id=? AND state='approved'", (key,))
            executed = False
        else:
            try:
                verdict = policies.request(row["account_id"], campaign_id, row["occurred_at"], "critical", evidence,
                                           transaction=row, critical=True)
                executed = verdict["status"] == "applied"
            except (KeyError, ValueError):
                executed = False
            db.execute("UPDATE approvals SET state=? WHERE id=?",
                       ("executed" if executed else "execution_failed", key))
        result = db.execute("SELECT * FROM approvals WHERE id=?", (key,)).fetchone()
    agent.flush(policies)
    agent.emit("approval", public(result))
    return executed
