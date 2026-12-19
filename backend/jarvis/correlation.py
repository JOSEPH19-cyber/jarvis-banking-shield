"""Rapproche les transactions suspectes associées à un bénéficiaire rare dans une fenêtre courte."""

from collections import Counter, defaultdict
from datetime import datetime, timedelta
from hashlib import sha256

MAX_BENEFICIARY_SHARE = .005


def correlate(detections, reference):
    """Construit les campagnes candidates à partir des anomalies et des fréquences historiques."""

    frequences_beneficiaires = Counter(event.beneficiary for event in reference)
    suspicions_par_beneficiaire = defaultdict(list)
    for detection in detections:
        beneficiary = detection["beneficiary_id"]
        if detection["suspect"] and frequences_beneficiaires[beneficiary] / max(1, len(reference)) <= MAX_BENEFICIARY_SHARE:
            suspicions_par_beneficiaire[beneficiary].append(detection)
    # Les fenêtres qui se chevauchent sont réunies pour éviter de compter deux fois un même épisode.
    campaigns = []
    for beneficiary, candidates in sorted(suspicions_par_beneficiaire.items()):
        candidates.sort(key=lambda row: (row["occurred_at"], row["event_id"]))
        start = 0
        for end, latest in enumerate(candidates):
            timestamp = datetime.fromisoformat(latest["occurred_at"])
            while timestamp - datetime.fromisoformat(candidates[start]["occurred_at"]) > timedelta(minutes=40):
                start += 1
            fenetre = candidates[start:end + 1]
            accounts = sorted({row["account_id"] for row in fenetre})
            if len(accounts) < 3:
                continue
            if campaigns and campaigns[-1]["beneficiary_id"] == beneficiary:
                previous = campaigns[-1]
                dernier_evenement_precedent = previous["chronology"][-1]["event_id"]
                if any(row["event_id"] == dernier_evenement_precedent for row in fenetre):
                    prior = previous["chronology"]
                    existing = {row["event_id"] for row in prior}
                    fenetre = [*prior, *(row for row in fenetre if row["event_id"] not in existing)]
                    previous["chronology"] = fenetre
                    previous["accounts"] = sorted({row["account_id"] for row in fenetre})
                    continue
            first = fenetre[0]["event_id"]
            identifier = sha256(f"{beneficiary}:{first}".encode()).hexdigest()[:20]
            campaigns.append({
                "campaign_id": f"C-{identifier}",
                "status": "potentially_coordinated",
                "beneficiary_id": beneficiary,
                "accounts": accounts,
                "chronology": fenetre,
                "confirmed_candidate_at": latest["occurred_at"],
                "evidence": {"historical_occurrences": frequences_beneficiaires[beneficiary], "window_minutes": 40,
                             "reference_size": len(reference),
                             "trigger_event_ids": [row["event_id"] for row in fenetre]},
            })
    for campaign in campaigns:
        campaign["confidence_index"] = round(min(.95, .4 + .07 * len(campaign["accounts"])), 2)
        campaign["relations"] = [
            {"account_id": row["account_id"], "event_id": row["event_id"],
             "beneficiary_id": campaign["beneficiary_id"], "observed_at": row["occurred_at"]}
            for row in campaign["chronology"]
        ]
    return campaigns
