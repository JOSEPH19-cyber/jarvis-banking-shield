"""Expose les analyses persistées et décrit les formats publics des anomalies et campagnes."""

import json
from pathlib import Path
from typing import Annotated, Literal

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, ConfigDict, Field

from .analysis import run_demo
from .store import connect


class AnalysisInput(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)

    seed: int = Field(default=42, ge=0, le=2**32 - 1)
    accounts: int = Field(default=1000, ge=1, le=3000)
    history: int = Field(default=36, ge=1, le=90)
    per_split: int = Field(default=4, ge=1, le=16)
    live_per_account: int = Field(default=2, ge=1, le=20)


class AnalysisRun(BaseModel):
    run_id: str


class AnalysisSummary(AnalysisRun):
    config: AnalysisInput
    model_version: str
    partition: Literal["demo"]


class Factor(BaseModel):
    feature: str
    value: float
    observed: int | str
    profile_reference: int | float


class Detection(BaseModel):
    event_id: str
    account_id: str
    occurred_at: str
    amount_minor: int
    beneficiary_id: str
    channel: Literal["mobile", "web", "branch"]
    score: float
    threshold: float
    suspect: bool
    factors: list[Factor]
    profile: str
    model_version: str
    explanation: str
    incident_status: Literal["below_threshold", "uncorrelated_anomaly",
                             "anomaly_with_common_beneficiary", "campaign_candidate"]


class DetectionPageItem(Detection):
    sequence: int


class CorrelationEvidence(BaseModel):
    historical_occurrences: int
    window_minutes: int
    reference_size: int
    trigger_event_ids: list[str]


class CorrelationRelation(BaseModel):
    account_id: str
    event_id: str
    beneficiary_id: str
    observed_at: str


class LegacyCampaign(BaseModel):
    campaign_id: str
    status: Literal["potentially_coordinated"]
    beneficiary_id: str
    accounts: list[str]
    chronology: list[Detection]
    confirmed_candidate_at: str
    evidence: CorrelationEvidence
    confidence_index: float
    relations: list[CorrelationRelation]


def analysis_routes(path: Path):
    """Construit les routes de consultation des analyses et de leurs preuves."""

    router = APIRouter(prefix="/analyses", tags=["Détection"])

    @router.post("", responses={200: {"model": AnalysisRun}})
    def create(payload: AnalysisInput):
        return {"run_id": run_demo(path, payload.model_dump())}

    def find_run(database, run_id):
        row = database.execute("SELECT * FROM analysis_runs WHERE id = ?", (run_id,)).fetchone()
        if row is None:
            raise HTTPException(status_code=404, detail="Analyse inconnue")
        return row

    @router.get("/{run_id}", responses={200: {"model": AnalysisSummary}})
    def summary(run_id: str):
        with connect(path) as database:
            row = find_run(database, run_id)
        return {"run_id": run_id, "config": json.loads(row["config_json"]),
                "model_version": row["model_version"], "partition": "demo"}

    @router.get("/{run_id}/detections", responses={200: {"model": list[DetectionPageItem]}})
    def detections(
        run_id: str,
        after: Annotated[int, Query(ge=0, le=100_000)] = 0,
        limit: Annotated[int, Query(ge=1, le=500)] = 100,
    ):
        with connect(path) as database:
            find_run(database, run_id)
            rows = database.execute(
                """SELECT sequence, result_json FROM detections WHERE run_id = ? AND sequence > ?
                   ORDER BY sequence LIMIT ?""", (run_id, after, limit)
            ).fetchall()
        return [{"sequence": row["sequence"], **json.loads(row["result_json"])} for row in rows]

    @router.get("/{run_id}/detections/{event_id}", responses={200: {"model": Detection}})
    def detection(run_id: str, event_id: str):
        with connect(path) as database:
            find_run(database, run_id)
            row = database.execute(
                "SELECT result_json FROM detections WHERE run_id = ? AND event_id = ?",
                (run_id, event_id),
            ).fetchone()
        if row is None:
            raise HTTPException(status_code=404, detail="Transaction analysée inconnue")
        return json.loads(row["result_json"])

    @router.get("/{run_id}/campaigns", responses={200: {"model": list[LegacyCampaign]}})
    def campaigns(run_id: str):
        with connect(path) as database:
            find_run(database, run_id)
            rows = database.execute(
                "SELECT result_json FROM campaigns WHERE run_id = ? ORDER BY campaign_id", (run_id,)
            ).fetchall()
        return [json.loads(row["result_json"]) for row in rows]

    return router
