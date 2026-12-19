"""Compare la défense réactive et le Predictive Shield sur les mêmes transactions."""

import argparse
import json
from time import perf_counter_ns

from .shield import VERSION, replay
from .shield_scenario import inputs

SEEDS = (271828, 161803, 8675309)


def metrics(data, labels, elapsed):
    """Mesure les effets observés à l’aide des étiquettes, après la fin du rejeu."""

    first_incident = {}
    for outcome in data["outcomes"]:
        evidence = outcome["evidence"]
        if labels[evidence["event_id"]] != "legitimate":
            first_incident.setdefault(evidence["account_id"], evidence["occurred_at"])
    leads = {}
    for assessment in data["exposures"]:
        account = assessment["account_id"]
        if assessment["status"] == "exposed" and account in first_incident:
            lead = (first_incident[account] - assessment["evaluated_at"]).total_seconds()
            if lead > 0:
                leads[account] = max(lead, leads.get(account, 0))
    proactive = [row for row in data["decisions"] if row["status"] == "applied"
                 and row["action"] in ("monitor", "challenge")]
    unnecessary = {row["account_id"] for row in proactive if row["account_id"] not in first_incident}
    legitimate, completed, friction, blocked, amount = 0, 0, 0, 0, 0
    for outcome in data["outcomes"]:
        evidence = outcome["evidence"]
        if labels[evidence["event_id"]] == "legitimate":
            legitimate += 1
            completed += outcome["result"] == "completed"
            friction += outcome["action"] in ("challenge", "suspend")
        elif outcome["result"] != "completed":
            blocked += 1
            amount += evidence["amount_minor"]
    return {"events": len(data["outcomes"]), "early_identified": len(leads),
            "anticipation_seconds": sorted(leads.values()), "legitimate_accounts_protected": len(unnecessary),
            "frauds_prevented": blocked, "amount_minor_prevented": amount,
            "legitimate_completed": completed, "legitimate_total": legitimate,
            "legitimate_success_rate": completed / legitimate,
            "legitimate_friction_count": friction, "replay_ms": elapsed / 1_000_000,
            "replay_us_per_event": elapsed / (len(data["outcomes"]) * 1000)}


def compare(seed, accounts):
    """Exécute les deux bras avec les mêmes événements et réponses de vérification."""

    config = dict(seed=seed, accounts=accounts, history=36, per_split=4, live_per_account=2)
    observations, reference, clients, verification, labels = inputs(config, evaluation=True)
    result = {}
    for mode, proactive in (("reactive", False), ("shield", True)):
        start = perf_counter_ns()
        replayed = replay(observations, reference, clients, verification, proactive)
        result[mode] = metrics(replayed, labels, perf_counter_ns() - start)
    return {"seed": seed, **result, "extra_us_per_event": result["shield"]["replay_us_per_event"]
            - result["reactive"]["replay_us_per_event"]}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--accounts", type=int, default=1000)
    args = parser.parse_args()
    if not 30 <= args.accounts <= 3000:
        parser.error("--accounts must be between 30 and 3000")
    print(json.dumps({"algorithm": VERSION, "accounts": args.accounts,
                      "runs": [compare(seed, args.accounts) for seed in SEEDS]}, indent=2))


if __name__ == "__main__":
    main()
