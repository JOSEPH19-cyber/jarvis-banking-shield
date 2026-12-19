"""Rejoue le Predictive Shield dans l’ordre des événements sous contrôle d’une politique déterministe."""

import json
from collections import Counter, defaultdict, deque
from datetime import datetime, timedelta
from hashlib import sha256
from math import exp, prod

import networkx as nx

from .detection import MODEL_VERSION
from .shield_scenario import inputs
from .store import connect

VERSION = "shield-v1"
FAMILIES = {"beneficiary": ("beneficiary_id", .65), "device": ("device_id", .85)}
WINDOW = timedelta(minutes=40)


def ranked_exposures(assessments):
    """Classe les comptes exposés par indice décroissant puis par identifiant stable."""

    return sorted((row for row in assessments if row["status"] == "exposed"),
                  key=lambda row: (-row["index"], row["account_id"]))


def identifier(*parts):
    """Produit un identifiant déterministe pour retrouver les décisions à l’identique."""

    return sha256(":".join(map(str, parts)).encode()).hexdigest()[:24]


def exposure(account, campaign, signals, seen, counts, reference_size, now, incident=False):
    """Combine les preuves passées par famille de signaux pour estimer l’exposition d’un compte."""

    contributions = []
    for family, (field, relevance) in FAMILIES.items():
        for value, preuve_campagne in signals[family].items():
            row = seen.get((account, family, value))
            if row is None or not row["occurred_at"] < now:
                continue
            rarete = max(0, 1 - counts[family, value] / max(1, reference_size * .005))
            recence = exp(-(now - row["occurred_at"]).total_seconds() / (48 * 3600))
            poids = relevance * rarete * recence
            if poids > 0:
                contributions.append({"family": family, "value": value, "weight": poids,
                                      "rarity": rarete, "recency": recence,
                                      "account_evidence": row, "campaign_evidence": preuve_campagne})
    # Une seule preuve par famille évite de compter plusieurs fois un signal redondant.
    meilleur_lien_par_famille = {}
    for contribution in sorted(contributions, key=lambda row: row["weight"]):
        meilleur_lien_par_famille[contribution["family"]] = contribution
    contributions = list(meilleur_lien_par_famille.values())
    score = campaign["confidence_index"] * (1 - prod(1 - row["weight"] for row in contributions))
    level = "high" if score >= .58 and len(contributions) >= 2 else "moderate" if score >= .23 else "low"
    return {"account_id": account, "campaign_id": campaign["campaign_id"], "index": score,
            "level": level, "status": "incident" if incident else "exposed" if level != "low" else "unaffected",
            "contributions": contributions, "reason": ("Incident déjà associé" if incident else
                "Liens directs datés avec les signaux de campagne" if contributions else "Aucun lien direct probant"),
            "evaluated_at": now, "algorithm_version": VERSION}


class Policies:
    """Contrôle les interventions simulées, leur durée et leur journal d’audit."""

    def __init__(self):
        self.active = {}
        self.journal = []
        self.keys = {}

    def request(self, account, campaign, now, level, rows, *, transaction=None,
                critical=False, durable=False, actor="simulation_engine"):
        """Vérifie la portée, les preuves et l’autorisation avant de journaliser un verdict."""

        evidence_ids = list(dict.fromkeys(row["event_id"] for row in rows))
        transaction_id = transaction["event_id"] if transaction else None
        key = identifier(account, campaign, now, level, actor, transaction_id, durable, critical,
                         *sorted(evidence_ids))
        if key in self.keys:
            return self.keys[key]
        action, minutes = {"moderate": ("monitor", 45), "high": ("challenge", 90),
                           "critical": ("suspend", 0), "low": ("normal", 0)}[level]
        valid = bool(rows) and all(row["occurred_at"] <= now for row in rows)
        allowed = actor == "simulation_engine" and not durable and valid
        denial = "Preuves, portée, autorisation ou durée hors politique"
        if level == "critical":
            eligible = allowed and self.critical_eligible(account, now, transaction, rows)
            allowed = eligible and critical
            if eligible and not critical:
                denial = "Approbation SOC requise"
        elif level != "low":
            prior = [row for row in rows if row["account_id"] == account and row["occurred_at"] < now]
            corroborating = [row for row in rows if row["account_id"] != account]
            matches = sum(bool({row[field] for row in prior} & {row[field] for row in corroborating})
                          for field, _ in FAMILIES.values())
            allowed = (allowed and campaign is not None and transaction is None
                       and account not in self.active and matches >= (2 if level == "high" else 1))
        entry = {"id": key, "account_id": account, "campaign_id": campaign, "transaction_id": transaction_id,
                 "level": level, "action": action, "status": "applied" if allowed else "denied", "actor": actor,
                 "reason": ("Critères transactionnels critiques réunis" if level == "critical" else
                            "Exposition justifiée par des liens datés") if allowed else denial,
                 "evidence_ids": evidence_ids, "occurred_at": now,
                 "expires_at": now + timedelta(minutes=minutes) if allowed and level != "low" else None,
                 "duration_seconds": minutes * 60 if allowed else 0, "protection_id": None}
        self.journal.append(entry)
        self.keys[key] = entry
        if allowed and minutes:
            self.active[account] = entry
        return entry

    @staticmethod
    def critical_eligible(account, now, transaction, rows):
        """Vérifie les critères transactionnels critiques indépendamment de l’accord du SOC."""

        return (transaction is not None and transaction["account_id"] == account
                and transaction["occurred_at"] == now and transaction["score"] >= .995
                and transaction in rows and all(row["occurred_at"] <= now for row in rows)
                and any(row["account_id"] != account and row["occurred_at"] >= now - timedelta(hours=2)
                        and all(row[field] == transaction[field] for field, _ in FAMILIES.values())
                        for row in rows))

    def end(self, account, at, expired=False):
        """Clôt une protection et conserve un événement distinct dans le journal."""

        protection = self.active.pop(account)
        status = "expired" if expired else "released"
        self.journal.append({**protection, "id": identifier(protection["id"], status),
                             "status": status, "action": "expire" if expired else "release",
                             "occurred_at": at, "protection_id": protection["id"],
                             "reason": "Échéance atteinte" if expired else "Vérification réussie"})

    def expire(self, now):
        """Applique les échéances selon l’horloge du rejeu."""

        for account, protection in list(self.active.items()):
            if protection["expires_at"] <= now:
                self.end(account, protection["expires_at"], expired=True)


def replay(observations, reference, accounts, verification, proactive, agent=None, *,
           direct_budget=None, direct_ranked=True, direct_critical=True):
    """Exécute chronologiquement la détection de campagne, les protections et leurs effets."""

    counts = Counter((family, value) for values in reference
                     for family, value in zip(FAMILIES, values))
    seen = {}
    windows = defaultdict(deque)
    campaigns, exposures, outcomes = [], [], []
    signaux_actifs = {}
    preuves_initiales = {}
    comptes_associes = set()
    decisions_par_evenement = {}
    policies = Policies()
    for row, suspect in observations:
        now, account = row["occurred_at"], row["account_id"]
        # Une protection échue ne doit plus influer sur la transaction suivante.
        policies.expire(now)
        beneficiary = row["beneficiary_id"]
        rare = counts["beneficiary", beneficiary] / max(1, len(reference)) <= .005
        if suspect and rare:
            window = windows[beneficiary]
            window.append(row)
            while now - window[0]["occurred_at"] > WINDOW:
                window.popleft()
            distinct = {item["account_id"] for item in window}
            comptes_par_appareil = defaultdict(set)
            for item in window:
                comptes_par_appareil[item["device_id"]].add(item["account_id"])
            shared = {value for value, owners in comptes_par_appareil.items() if len(owners) >= 2
                      and counts["device", value] / max(1, len(reference)) <= .005}
            if beneficiary not in signaux_actifs and len(distinct) >= 3 and shared:
                campaign = {"campaign_id": "S-" + identifier(beneficiary, row["event_id"]),
                            "confirmed_at": now, "confidence_index": min(.95, .70 + .04 * len(distinct)),
                            "evidence_ids": [item["event_id"] for item in window]}
                signals = {"beneficiary": {beneficiary: row},
                           "device": {item["device_id"]: item for item in window if item["device_id"] in shared}}
                campaigns.append(campaign)
                signaux_actifs[beneficiary] = (campaign, signals)
                preuves_initiales[beneficiary] = list(window)
                comptes_associes.update((campaign["campaign_id"], member) for member in distinct)
                if proactive:
                    assessments = []
                    for member in accounts:
                        assessment = exposure(member, campaign, signals, seen, counts, len(reference), now,
                                              member in distinct)
                        exposures.append(assessment)
                        assessments.append(assessment)
                    if agent is None:
                        selected = (ranked_exposures(assessments) if direct_ranked and direct_budget is not None
                                    else [item for item in assessments if item["status"] == "exposed"])
                        selected = [item for item in selected if item["account_id"] not in policies.active]
                        for assessment in selected[:direct_budget]:
                            member = assessment["account_id"]
                            evidence = [item[key] for item in assessment["contributions"]
                                        for key in ("account_evidence", "campaign_evidence")]
                            policies.request(member, campaign["campaign_id"], now, assessment["level"], evidence)
                        policies.request(account, campaign["campaign_id"], now, "critical", [row],
                                         transaction=row, durable=True, actor="simulation_probe")
                    else:
                        agent.cycle(campaign, assessments, outcomes, row, policies)

        linked = signaux_actifs.get(beneficiary)
        matches = (linked is not None and row["device_id"] in linked[1]["device"]
                   and now - linked[0]["confirmed_at"] <= timedelta(hours=2))
        action, resultat_verification, result = "normal", "not_requested", "completed"
        if suspect and matches:
            campaign, signals = linked
            member_key = (campaign["campaign_id"], account)
            if proactive and member_key not in comptes_associes:
                exposures.append(exposure(account, campaign, signals, seen, counts, len(reference), now, True))
                comptes_associes.add(member_key)
            if row["score"] >= .995:
                evidence = [row, *signals["device"].values(), *signals["beneficiary"].values()]
                if agent is not None:
                    decision = agent.critical_decision(row, evidence, preuves_initiales[beneficiary],
                                                       campaign["campaign_id"], policies)
                else:
                    decision = policies.request(account, campaign["campaign_id"], now, "critical",
                                                evidence, transaction=row, critical=direct_critical)
                if decision and decision["status"] == "applied":
                    action, result = "suspend", "suspended"
                    decisions_par_evenement[row["event_id"]] = decision["id"]
        if action == "normal" and account in policies.active:
            protection = policies.active[account]
            action = protection["action"]
            decisions_par_evenement[row["event_id"]] = protection["id"]
            if action == "challenge":
                if verification[row["event_id"]]:
                    resultat_verification = "passed"
                    if agent is None:
                        policies.end(account, now)
                else:
                    resultat_verification, result = "failed", "challenge_failed"
        outcomes.append({"evidence": row, "action": action, "result": result, "verification": resultat_verification})
        if agent is not None:
            agent.observe(outcomes[-1], suspect, policies)
        # L’événement courant n’entre dans l’historique qu’après la décision qui le concerne.
        for family, (field, _) in FAMILIES.items():
            seen[account, family, row[field]] = row
    end = observations[-1][0]["occurred_at"] + timedelta(minutes=90)
    policies.expire(end)
    if agent is not None:
        agent.finish(policies)
    return {"campaigns": campaigns, "exposures": exposures, "outcomes": outcomes,
            "decisions": sorted(policies.journal, key=lambda row: row["occurred_at"]),
            "outcome_decisions": decisions_par_evenement, "end": end}


def graph_at(data, campaign_id, cutoff):
    """Projette le sous-graphe de campagne avec les preuves disponibles à la date demandée."""

    campaign = next((item for item in data["campaigns"] if item["campaign_id"] == campaign_id
                     and item["confirmed_at"] <= cutoff), None)
    if campaign is None:
        return None
    graph = nx.MultiDiGraph()
    primary = f"campaign:{campaign_id}"
    graph.add_node(primary, id=primary, type="campaign", observed_at=campaign["confirmed_at"])
    visible = [item["evidence"] for item in data["outcomes"] if item["evidence"]["occurred_at"] <= cutoff]
    original = set(campaign["evidence_ids"])
    seeds = [row for row in visible if row["event_id"] in original]
    relevant = {row[field] for row in seeds for field, _ in FAMILIES.values()}
    for row in visible:
        if not any(row[field] in relevant for field, _ in FAMILIES.values()):
            continue
        at = row["occurred_at"]
        values = {"account": row["account_id"], "transaction": row["event_id"],
                  "beneficiary": row["beneficiary_id"], "device": row["device_id"]}
        nodes = {kind: f"{kind}:{value}" for kind, value in values.items()}
        for kind, node in nodes.items():
            if node not in graph:
                graph.add_node(node, id=node, type=kind, observed_at=at)
        edges = [("initiated", nodes["account"], nodes["transaction"], 1),
                 ("targets", nodes["transaction"], nodes["beneficiary"], .65),
                 ("uses", nodes["transaction"], nodes["device"], .85)]
        if row["event_id"] in original:
            edges.append(("correlates", nodes["transaction"], primary, campaign["confidence_index"]))
        for kind, source, destination, weight in edges:
            edge_id = f"{row['event_id']}:{kind}"
            graph.add_edge(source, destination, key=edge_id, id=edge_id, type=kind, source=source,
                           destination=destination, observed_at=max(at, campaign["confirmed_at"]) if kind == "correlates" else at,
                           weight=weight, provenance="candidate_correlation" if kind == "correlates" else "synthetic_event",
                           evidence=row)
    return {"campaign": campaign, "nodes": list(graph.nodes.values()),
            "relations": [attributes for _, _, attributes in graph.edges(data=True)]}


def load_run(path, run_id):
    """Recharge un rejeu persisté en rétablissant les horodatages utilisés par le moteur."""

    def dates(row):
        for name in ("end", "occurred_at", "evaluated_at", "confirmed_at", "expires_at"):
            if isinstance(row.get(name), str):
                row[name] = datetime.fromisoformat(row[name])
        return row

    with connect(path) as database:
        row = database.execute("SELECT result_json FROM shield_runs WHERE id = ?", (run_id,)).fetchone()
    return json.loads(row[0], object_hook=dates) if row else None


def simulate_run(path, config):
    """Calcule ou retrouve un rejeu du bouclier identifié par sa configuration."""

    run_id = identifier(VERSION, MODEL_VERSION, json.dumps(config, sort_keys=True))
    existing = load_run(path, run_id)
    if existing:
        return run_id, existing["end"]
    observations, reference, accounts, verification, _ = inputs(config)
    data = replay(observations, reference, accounts, verification, proactive=True)
    with connect(path) as database:
        database.execute("INSERT INTO shield_runs VALUES (?, ?) ON CONFLICT(id) DO NOTHING",
                         (run_id, json.dumps(data, default=datetime.isoformat, ensure_ascii=False)))
    return run_id, data["end"]
