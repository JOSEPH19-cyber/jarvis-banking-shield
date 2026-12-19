"""Compare les bras A, B et C et isole l’effet des contraintes du fallback."""

import argparse
import json
from pathlib import Path
from tempfile import TemporaryDirectory
from time import perf_counter_ns

from .agent import MAX_ACTIONS, Agent
from .evaluate_shield import SEEDS, metrics
from .shield import replay
from .shield_scenario import inputs
from .store import connect, initialize


class CounterfactualAgent(Agent):
    """Agent d’évaluation qui reproduit l’autorisation critique de référence hors de l’API."""

    def critical_decision(self, row, evidence, original_evidence, campaign_id, policies):
        return policies.request(row["account_id"], campaign_id, row["occurred_at"], "critical",
                                evidence, transaction=row, critical=True)


def compare(seed, diagnostic=False):
    """Compare les bras appariés, puis isole les contraintes lorsque le diagnostic est demandé."""

    details = {}
    observations, reference, accounts, verification, labels = inputs(
        dict(seed=seed, accounts=1000, history=36, per_split=4, live_per_account=2),
        evaluation=True, details=details,
    )
    result = {}
    traces = {}
    with TemporaryDirectory() as folder:
        path = Path(folder) / "benchmark.sqlite3"
        initialize(path)
        def execute(mode, proactive=True, orchestrator=None, **options):
            start = perf_counter_ns()
            outcome = replay(observations, reference, accounts, verification, proactive, agent=orchestrator,
                             **options)
            result[mode] = metrics(outcome, labels, perf_counter_ns() - start)
            result[mode]["denied"] = sum(item["status"] == "denied" for item in outcome["decisions"])
            traces[mode] = outcome

        execute("A", False)
        execute("B")
        execute("C", orchestrator=make_agent(path, "C", details))
        if diagnostic:
            execute("B_no_soc", direct_critical=False)
            execute("B_5", direct_budget=MAX_ACTIONS)
            execute("B_5_no_soc", direct_budget=MAX_ACTIONS, direct_critical=False)
            execute("B_5_account_order_no_soc", direct_budget=MAX_ACTIONS, direct_ranked=False,
                    direct_critical=False)
            execute("C_unlimited_no_soc", orchestrator=make_agent(path, "C_unlimited_no_soc", details,
                                                                 budget=None))
            execute("C_5_shared_critical", orchestrator=make_agent(path, "C_5_shared_critical", details,
                                                                  shared_critical=True))
            execute("C_unlimited_shared_critical", orchestrator=make_agent(
                path, "C_unlimited_shared_critical", details, budget=None, shared_critical=True))
            result["fraud_traces"] = differences(traces, labels)
    return {"seed": seed, **result}


def make_agent(path, mode, details, budget=MAX_ACTIONS, shared_critical=False):
    with connect(path) as db:
        db.execute("INSERT INTO agent_runs VALUES (?,'complete','fallback',0)", (mode,))
    agent_class = CounterfactualAgent if shared_critical else Agent
    agent = agent_class(path, mode, "fallback")
    agent.details = details
    agent.action_budget = budget
    return agent


def differences(traces, labels):
    """Retient les transactions frauduleuses dont l’issue diffère entre les bras."""

    by_mode = {mode: {row["evidence"]["event_id"]: row for row in replayed["outcomes"]}
               for mode, replayed in traces.items()}
    differences = []
    for event_id, outcome in by_mode["B"].items():
        if labels[event_id] == "legitimate":
            continue
        results = {mode: rows[event_id]["result"] for mode, rows in by_mode.items()}
        if len(set(results.values())) > 1:
            differences.append({"event_id": event_id, "account_id": outcome["evidence"]["account_id"],
                                "amount_minor": outcome["evidence"]["amount_minor"], "results": results})
    return differences


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--diagnostic", action="store_true")
    args = parser.parse_args()
    print(json.dumps({"agent_mode": "fallback", "human_review": False,
                      "runs": [compare(seed, args.diagnostic) for seed in SEEDS]},
                     indent=2))
