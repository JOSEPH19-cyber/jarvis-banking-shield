"""Assemble les API locales, le démarrage SQLite et le flux de transactions de base."""

import asyncio
import json
import os
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Annotated, Literal
from urllib.parse import urlsplit

from fastapi import FastAPI, HTTPException, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, ConfigDict, Field

from .analysis_api import analysis_routes
from .agent_api import agent_routes
from .approvals import routes as approval_routes
from .shield_api import shield_routes
from .store import connect, create_scenario, initialize


class ScenarioInput(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)

    seed: int = Field(default=42, ge=0, le=2**32 - 1)
    account_count: int = Field(default=1000, ge=1, le=10_000)
    transaction_count: int = Field(default=2000, ge=1, le=50_000)


class ScenarioOutput(ScenarioInput):
    id: str


class Transaction(BaseModel):
    sequence: int
    account_id: str
    occurred_at: str
    amount_minor: int
    channel: Literal["mobile", "web", "branch"]
    beneficiary_id: str


class Health(BaseModel):
    status: Literal["ok"]
    mode: Literal["simulation"]


def create_app(path: Path | None = None):
    """Assemble les routes et configure le cycle de vie du service local."""

    path = path if path is not None else Path(os.getenv("JARVIS_DB", "var/demo.sqlite3"))

    @asynccontextmanager
    async def lifespan(_: FastAPI):
        initialize(path)
        with connect(path) as database:
            database.execute("""INSERT INTO agent_events(run_id,kind,mode,payload)
                             SELECT id,'error',mode,'{"reason":"Rejeu interrompu par un redémarrage"}'
                             FROM agent_runs WHERE status='running'""")
            database.execute("UPDATE agent_runs SET status='failed' WHERE status='running'")
            database.execute("UPDATE approvals SET state='expired' WHERE state IN ('pending','approved')")
        yield

    app = FastAPI(title="JARVIS Banking Shield · Simulation", lifespan=lifespan)
    origins = [origin.strip() for origin in os.getenv(
        "JARVIS_CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173"
    ).split(",") if origin.strip()]
    for origin in origins:
        parsed = urlsplit(origin)
        if (parsed.scheme not in ("http", "https") or parsed.hostname not in ("localhost", "127.0.0.1", "::1")
                or parsed.path or parsed.query or parsed.fragment or parsed.username or parsed.password):
            raise ValueError("JARVIS_CORS_ORIGINS requiert des origines de boucle locale explicites")
    app.add_middleware(CORSMiddleware, allow_origins=origins, allow_methods=["GET", "POST"],
                       allow_headers=["Content-Type", "Last-Event-ID", "Authorization"], allow_credentials=False)
    app.include_router(analysis_routes(path))
    app.include_router(shield_routes(path))
    app.include_router(agent_routes(path))
    app.include_router(approval_routes(path))

    @app.get("/scenarios/{scenario_id}/accounts")
    def scenario_accounts(scenario_id: str, after: str = "",
                          limit: Annotated[int, Query(ge=1, le=500)] = 100) -> list[dict[str, str]]:
        with connect(path) as database:
            if not database.execute("SELECT 1 FROM scenarios WHERE id=?", (scenario_id,)).fetchone():
                raise HTTPException(404, "Scénario inconnu")
            rows = database.execute("SELECT id FROM accounts WHERE scenario_id=? AND id>? ORDER BY id LIMIT ?",
                                    (scenario_id, after, limit)).fetchall()
        return [{"account_id": row["id"]} for row in rows]

    def read_events(scenario_id: str, after: int, limit: int):
        with connect(path) as database:
            if database.execute("SELECT 1 FROM scenarios WHERE id = ?", (scenario_id,)).fetchone() is None:
                raise HTTPException(status_code=404, detail="Scénario inconnu")
            rows = database.execute(
                """SELECT sequence, account_id, occurred_at, amount_minor, channel, beneficiary_id
                   FROM transactions WHERE scenario_id = ? AND sequence > ?
                   ORDER BY sequence LIMIT ?""",
                (scenario_id, after, limit),
            )
            return [dict(row) for row in rows]

    @app.get("/health", responses={200: {"model": Health}})
    def health():
        with connect(path) as database:
            database.execute("SELECT 1 FROM scenarios LIMIT 1")
        return {"status": "ok", "mode": "simulation"}

    @app.post("/scenarios", responses={200: {"model": ScenarioOutput}})
    def scenarios(payload: ScenarioInput):
        return create_scenario(path, payload.seed, payload.account_count, payload.transaction_count)

    @app.get("/scenarios/{scenario_id}/transactions", responses={200: {"model": list[Transaction]}})
    def transactions(
        scenario_id: str,
        after: Annotated[int, Query(ge=0, le=50_000)] = 0,
        limit: Annotated[int, Query(ge=1, le=500)] = 100,
    ):
        return read_events(scenario_id, after, limit)

    @app.get("/scenarios/{scenario_id}/stream", response_class=StreamingResponse,
             responses={200: {"content": {"text/event-stream": {"schema": {"type": "string"}}}}})
    def stream(
        scenario_id: str,
        request: Request,
        after: Annotated[int, Query(ge=0, le=50_000)] = 0,
        interval_ms: Annotated[int, Query(ge=0, le=5000)] = 100,
    ):
        last_id = request.headers.get("last-event-id")
        if last_id is not None:
            if (
                not last_id.isascii()
                or not last_id.isdecimal()
                or len(last_id) > 5
                or int(last_id) > 50_000
            ):
                raise HTTPException(status_code=422, detail="Curseur SSE invalide")
            after = max(after, int(last_id))
        # La séquence sert de curseur commun entre la lecture paginée et la reprise SSE.
        events = read_events(scenario_id, after, 50_000)

        async def replay():
            for event in events:
                yield f"id: {event['sequence']}\nevent: transaction\ndata: {json.dumps(event)}\n\n"
                if interval_ms:
                    await asyncio.sleep(interval_ms / 1000)
            yield "event: complete\ndata: {}\n\n"

        return StreamingResponse(replay(), media_type="text/event-stream", headers={"Cache-Control": "no-cache"})

    return app


app = create_app()
