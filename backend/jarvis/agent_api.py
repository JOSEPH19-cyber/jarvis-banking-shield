"""Expose les commandes de rejeu et le journal SSE de JARVIS."""

import asyncio
import json
import os
from sqlite3 import IntegrityError
from typing import Literal
from uuid import uuid4

from fastapi import APIRouter, BackgroundTasks, HTTPException, Request
from fastapi.responses import StreamingResponse
from pydantic import BaseModel

from .agent import Agent, ChatCompletions, catalog
from .shield_api import ShieldInput
from .store import connect


class AgentInput(ShieldInput):
    mode: Literal["fallback", "llm"] = "fallback"
    human_review: bool = False


class RunState(BaseModel):
    id: str
    status: Literal["running", "complete", "failed", "stopped"]
    mode: Literal["fallback", "llm"]
    stopped: bool


class AuditEvent(BaseModel):
    sequence: int
    kind: Literal["observation", "alert", "plan", "tool", "decision", "outcome", "review",
                  "report", "notification", "degraded", "error", "approval", "transactions",
                  "risk_snapshot", "indicators"]
    mode: Literal["fallback", "llm"]
    payload: dict


def agent_routes(path):
    """Construit les routes de pilotage et de lecture du journal agentique."""

    router = APIRouter(prefix="/agent", tags=["JARVIS"])

    @router.get("/tools")
    def tools():
        return catalog()

    @router.get("/runs/{run_id}", response_model=RunState)
    def state(run_id: str):
        with connect(path) as db:
            row = db.execute("SELECT * FROM agent_runs WHERE id=?", (run_id,)).fetchone()
        if row is None:
            raise HTTPException(404, "Rejeu JARVIS inconnu")
        return dict(row)

    @router.post("/runs", response_model=RunState, status_code=202)
    def create(payload: AgentInput, tasks: BackgroundTasks):
        if payload.human_review and len(os.getenv("JARVIS_SOC_TOKEN", "")) < 24:
            raise HTTPException(503, "Configurer JARVIS_SOC_TOKEN avant un rejeu interactif")
        run_id = uuid4().hex
        mode = payload.mode
        try:
            with connect(path) as db:
                db.execute("INSERT INTO agent_runs(id,status,mode) VALUES (?,?,?)", (run_id, "running", mode))
        except IntegrityError as error:
            raise HTTPException(409, "JARVIS exécute déjà un rejeu") from error
        agent = Agent(path, run_id, mode, human_review=payload.human_review)
        if mode == "llm":
            try:
                agent.provider = ChatCompletions()
            except (KeyError, ValueError):
                agent.mode = "fallback"
                agent.emit("degraded", {"reason": "Configuration LLM indisponible ou invalide"})
                with connect(path) as db:
                    db.execute("UPDATE agent_runs SET mode='fallback' WHERE id=?", (run_id,))
        tasks.add_task(agent.run, payload.model_dump(exclude={"mode", "human_review"}))
        return state(run_id)

    @router.post("/runs/{run_id}/stop", response_model=RunState)
    def stop(run_id: str):
        state(run_id)
        with connect(path) as db:
            db.execute("UPDATE agent_runs SET stopped=1 WHERE id=? AND status='running'", (run_id,))
        return state(run_id)

    @router.get("/runs/{run_id}/events", response_model=list[AuditEvent])
    def events(run_id: str, after: int = 0, kind: str | None = None):
        state(run_id)
        if not 0 <= after <= 2**63 - 1:
            raise HTTPException(422, "Curseur invalide")
        with connect(path) as db:
            rows = db.execute("""SELECT sequence,kind,mode,payload FROM agent_events
                                 WHERE run_id=? AND sequence>? AND (? IS NULL OR kind=?)
                                 ORDER BY sequence LIMIT 200""", (run_id, after, kind, kind)).fetchall()
        return [dict(row) | {"payload": json.loads(row["payload"])} for row in rows]

    @router.get("/runs/{run_id}/stream", response_class=StreamingResponse,
                responses={200: {"content": {"text/event-stream": {"schema": {"type": "string"}}}}})
    def stream(run_id: str, request: Request, after: int = 0):
        state(run_id)
        header = request.headers.get("last-event-id")
        if header is not None:
            if not header.isascii() or not header.isdecimal() or len(header) > 19:
                raise HTTPException(422, "Curseur invalide")
            after = max(after, int(header))
        if not 0 <= after <= 2**63 - 1:
            raise HTTPException(422, "Curseur invalide")

        async def feed():
            cursor = after
            while not await request.is_disconnected():
                # Lire l’état terminal avant les événements évite de perdre le dernier lot.
                status = state(run_id)["status"]
                batch = events(run_id, cursor)
                for row in batch:
                    cursor = row["sequence"]
                    yield f"id: {cursor}\nevent: agent\ndata: {json.dumps(row, ensure_ascii=False)}\n\n"
                if status != "running" and len(batch) < 200:
                    yield f"event: complete\ndata: {json.dumps({'status': status})}\n\n"
                    break
                if not batch:
                    await asyncio.sleep(.4)

        return StreamingResponse(feed(), media_type="text/event-stream", headers={"Cache-Control": "no-cache"})

    return router
