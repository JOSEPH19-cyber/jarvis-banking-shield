"""Expose les rejeux du bouclier, les vues temporelles et les schémas destinés au frontend."""

from datetime import datetime
from pathlib import Path
from typing import Annotated, Literal

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, Field

from .analysis_api import AnalysisInput

Level = Literal["low", "moderate", "high", "critical"]


class ShieldInput(AnalysisInput):
    accounts: int = Field(default=1000, ge=30, le=3000)


class ShieldRun(BaseModel):
    run_id: str
    algorithm_version: str
    as_of: datetime


class Node(BaseModel):
    id: str
    type: Literal["account", "transaction", "campaign", "beneficiary", "device"]
    observed_at: datetime


class Evidence(BaseModel):
    event_id: str
    account_id: str
    occurred_at: datetime
    amount_minor: int
    beneficiary_id: str
    device_id: str
    score: float


class Relation(BaseModel):
    id: str
    type: Literal["initiated", "targets", "uses", "correlates"]
    source: str
    destination: str
    observed_at: datetime
    weight: float
    provenance: str
    evidence: Evidence


class Campaign(BaseModel):
    campaign_id: str
    confirmed_at: datetime
    confidence_index: float
    evidence_ids: list[str]


class Graph(BaseModel):
    campaign: Campaign
    nodes: list[Node]
    relations: list[Relation]


class Contribution(BaseModel):
    family: Literal["beneficiary", "device"]
    value: str
    weight: float
    rarity: float
    recency: float
    account_evidence: Evidence
    campaign_evidence: Evidence


class Exposure(BaseModel):
    account_id: str
    campaign_id: str
    index: float
    level: Level
    status: Literal["incident", "exposed", "unaffected"]
    contributions: list[Contribution]
    reason: str
    evaluated_at: datetime
    algorithm_version: str


class Decision(BaseModel):
    id: str
    account_id: str
    campaign_id: str | None
    transaction_id: str | None
    level: Level
    action: Literal["normal", "monitor", "challenge", "suspend", "expire", "release"]
    status: Literal["applied", "denied", "expired", "released"]
    actor: Literal["simulation_engine", "simulation_probe"]
    reason: str
    evidence_ids: list[str]
    occurred_at: datetime
    expires_at: datetime | None
    duration_seconds: int
    protection_id: str | None


class Outcome(BaseModel):
    evidence: Evidence
    action: Literal["normal", "monitor", "challenge", "suspend"]
    result: Literal["completed", "challenge_failed", "suspended"]
    verification: Literal["passed", "failed", "not_requested"]


class CampaignList(BaseModel):
    campaigns: list[Campaign]


def shield_routes(path: Path):
    """Construit les routes donnant une vue du rejeu à l’instant demandé."""

    from .shield import VERSION, load_run, simulate_run, graph_at

    router = APIRouter(prefix="/shield/runs", tags=["Predictive Shield"])

    def read(run_id, at):
        data = load_run(path, run_id)
        if data is None:
            raise HTTPException(404, "Rejeu du bouclier inconnu")
        if at is not None and at.utcoffset() is None:
            raise HTTPException(422, "Horodatage avec fuseau requis")
        cutoff = min(at, data["end"]) if at else data["end"]
        return data, cutoff

    @router.post("", response_model=ShieldRun)
    def create(payload: ShieldInput):
        run_id, end = simulate_run(path, payload.model_dump())
        return {"run_id": run_id, "algorithm_version": VERSION, "as_of": end}

    @router.get("/{run_id}/campaigns", response_model=CampaignList)
    def campaigns(run_id: str, at: datetime | None = None):
        data, cutoff = read(run_id, at)
        return {"campaigns": [item for item in data["campaigns"] if item["confirmed_at"] <= cutoff]}

    @router.get("/{run_id}/campaigns/{campaign_id}/graph", response_model=Graph)
    def graph(run_id: str, campaign_id: str, at: datetime | None = None):
        data, cutoff = read(run_id, at)
        result = graph_at(data, campaign_id, cutoff)
        if result is None:
            raise HTTPException(404, "Campagne indisponible à cet instant")
        return result

    @router.get("/{run_id}/campaigns/{campaign_id}/exposures", response_model=list[Exposure])
    def exposures(run_id: str, campaign_id: str, at: datetime | None = None,
                  status: Literal["incident", "exposed", "unaffected"] | None = None):
        data, cutoff = read(run_id, at)
        if not any(item["campaign_id"] == campaign_id and item["confirmed_at"] <= cutoff
                   for item in data["campaigns"]):
            raise HTTPException(404, "Campagne indisponible à cet instant")
        latest = {}
        for row in data["exposures"]:
            if row["campaign_id"] == campaign_id and row["evaluated_at"] <= cutoff:
                latest[row["account_id"]] = row
        return [row for row in latest.values() if status is None or row["status"] == status]

    @router.get("/{run_id}/decisions", response_model=list[Decision])
    def decisions(run_id: str, at: datetime | None = None, account_id: str | None = None):
        data, cutoff = read(run_id, at)
        return [row for row in data["decisions"] if row["occurred_at"] <= cutoff
                and (account_id is None or row["account_id"] == account_id)]

    @router.get("/{run_id}/outcomes", response_model=list[Outcome])
    def outcomes(run_id: str, at: datetime | None = None, account_id: str | None = None,
                 after: Annotated[int, Query(ge=0)] = 0, limit: Annotated[int, Query(ge=1, le=500)] = 100):
        data, cutoff = read(run_id, at)
        rows = [row for row in data["outcomes"] if row["evidence"]["occurred_at"] <= cutoff
                and (account_id is None or row["evidence"]["account_id"] == account_id)]
        return rows[after:after + limit]

    return router
