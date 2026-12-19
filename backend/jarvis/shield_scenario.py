"""Prépare les transactions, les preuves observables et les réponses de vérification du rejeu."""

from dataclasses import replace
from datetime import timedelta
from random import Random

from .datasets import build_labeled_dataset
from .detection import Detector


def inputs(config, evaluation=False, details=None):
    """Construit les entrées communes aux bras du rejeu et restitue les étiquettes séparément."""

    data, etiquettes_demo, etiquettes_evaluation = build_labeled_dataset(**config)
    events = data.evaluation if evaluation else data.demo
    labels = dict(etiquettes_evaluation if evaluation else etiquettes_demo)
    rng = Random(config["seed"] * 17 + (43 if evaluation else 7))
    rafale = [event for event in events if labels[event.id] == "coordinated"
             and event.beneficiary == "SHARED-17"]
    start = rafale[0].timestamp
    existing = {event.account for event in events if labels[event.id] != "legitimate"}
    candidates = rng.sample(sorted(set(data.cohorts) - existing), 8)
    devices = {event.id: "DEVICE-SHARED-17" for i, event in enumerate(rafale) if i % 5 != 4}
    added = []

    def append(event, identifier, instant, beneficiary, device, truth, multiplier=1):
        addition = replace(event, id=identifier, timestamp=instant, beneficiary=beneficiary,
                           amount_minor=int(event.amount_minor * multiplier))
        added.append(addition)
        labels[identifier] = truth
        devices[identifier] = device

    transactions_modeles = {}
    for event in data.reference:
        transactions_modeles[event.account] = event
    for i, account in enumerate(candidates):
        template = transactions_modeles[account]
        beneficiary = "SHARED-17" if i < 5 else "PUBLIC-00"
        device = "DEVICE-SHARED-17" if i != 7 else f"D-{account}"
        append(template, f"shield-before-{i}", start - timedelta(hours=3, minutes=i),
               beneficiary, device, "legitimate")
        delay = (45, 48, 53, 56, 125, 45, 118, 65)[i] + rng.randrange(7)
        truth = "coordinated" if i in (0, 1, 4, 7) else "legitimate"
        # Les tentatives tardives sont plus ou moins visibles et peuvent suivre l’expiration d’une protection.
        appareil_tardif = device if i % 4 != 1 else f"D-{account}"
        beneficiaire_tardif = beneficiary if i != 0 else "PUBLIC-02"
        append(template, f"shield-after-{i}", start + timedelta(minutes=delay),
               beneficiaire_tardif, appareil_tardif, truth, rng.uniform(1.05, 4.6) if truth != "legitimate" else 1)

    events = sorted((*events, *added), key=lambda event: (event.timestamp, event.id))
    detector = Detector(data.cohorts, data.reference, data.train, data.validation, config["seed"])
    prior = (*data.reference, *data.train, *data.validation)
    scored = list(detector.analyze(events, prior))
    if details is not None:
        details.update((row["event_id"], row) for row in scored)
    # Les réponses de vérification sont fixées avant le rejeu pour comparer les bras sur les mêmes événements.
    # Elles ne sont utilisées que lorsqu’une vérification supplémentaire a lieu.
    verification = {event.id: rng.random() < (.25 if labels[event.id] != "legitimate" else .94)
                    for event in events}
    evidence = [{
        "event_id": event.id, "account_id": event.account, "occurred_at": event.timestamp,
        "amount_minor": event.amount_minor, "beneficiary_id": event.beneficiary,
        "device_id": devices.get(event.id, f"D-{event.account}"), "score": result["score"],
    } for event, result in zip(events, scored)]
    observations = [(row, result["suspect"]) for row, result in zip(evidence, scored)]
    reference = [(event.beneficiary, f"D-{event.account}") for event in data.reference]
    return observations, reference, sorted(data.cohorts), verification, labels
