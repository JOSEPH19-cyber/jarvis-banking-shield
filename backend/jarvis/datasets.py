"""Génère des partitions synthétiques chronologiques et sépare les étiquettes d’évaluation."""

from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from random import Random


@dataclass(frozen=True)
class Event:
    """Décrit une transaction observable par les composants opérationnels."""

    id: str
    account: str
    timestamp: datetime
    amount_minor: int
    beneficiary: str
    channel: str


@dataclass(frozen=True)
class Dataset:
    """Rassemble les données chronologiques utilisées par le détecteur et les rejeux."""

    cohorts: dict[str, str]
    reference: tuple[Event, ...]
    train: tuple[Event, ...]
    validation: tuple[Event, ...]
    demo: tuple[Event, ...]
    evaluation: tuple[Event, ...]


def build_dataset(seed=42, accounts=1000, history=36, per_split=4, live_per_account=2):
    """Produit les partitions opérationnelles sans exposer les étiquettes."""

    dataset, _, _ = _build(seed, accounts, history, per_split, live_per_account, capture_labels=False)
    return dataset


def build_labeled_dataset(seed=42, accounts=1000, history=36, per_split=4, live_per_account=2):
    """Fournit les partitions et la vérité synthétique réservée à la simulation et à l’évaluation."""

    return _build(seed, accounts, history, per_split, live_per_account, capture_labels=True)


def _build(seed, accounts, history, per_split, live_per_account, capture_labels):
    epoch = datetime(2025, 1, 1, tzinfo=timezone.utc)
    cohorts = {f"ACC-{i:05d}": ("quotidien", "familial", "professionnel")[i % 3]
               for i in range(1, accounts + 1)}
    names = tuple(cohorts)
    preferences = Random(seed)
    habits = {}
    for i, account in enumerate(names):
        median, hour, channel = ((1800, 12, "mobile"), (7500, 19, "web"),
                                 (25000, 10, "web"))[i % 3]
        frequency = (.70, 1.0, 1.30)[i % 3] * preferences.uniform(.82, 1.18)
        habits[account] = (median * preferences.uniform(.65, 1.5), hour, channel, frequency)

    def partition(name, day, days, volume, stream_seed, live=False):
        rng = Random(stream_seed)
        start = epoch + timedelta(days=day)
        labels = {}
        events = []

        def append(account, timestamp, amount, beneficiary, channel, label="legitimate"):
            identifier = f"{name}-{len(events) + 1:07d}"
            events.append(Event(identifier, account, timestamp, amount, beneficiary, channel))
            if live and capture_labels:
                labels[identifier] = label

        for account in names:
            median, hour, channel, frequency = habits[account]
            for _ in range(max(1, round(volume * frequency))):
                unusual = rng.random() < (.055 if live else .018)
                amount = int(median * rng.lognormvariate(.9 if unusual else 0, .48))
                hour_at = rng.randrange(24) if unusual else round(rng.gauss(hour, 2.7)) % 24
                minute = rng.randrange(60)
                instant = start + timedelta(days=rng.randrange(days), hours=hour_at, minutes=minute)
                beneficiary = (f"{account}-B{rng.randrange(4)}" if rng.random() < .84
                               else f"PUBLIC-{rng.randrange(12):02d}")
                used_channel = channel if rng.random() < .83 else rng.choice(("web", "mobile", "branch"))
                append(account, instant, max(1, amount), beneficiary, used_channel)

        if live:
            burst = start + timedelta(days=days // 2, hours=2)
            intensive = [a for a in names if cohorts[a] != "professionnel"]
            pool = intensive or list(names)
            for index, account in enumerate(rng.sample(pool, min(12, len(pool)))):
                median, _, channel, _ = habits[account]
                beneficiary = "SHARED-17" if index % 5 else f"PUBLIC-{index:02d}"
                amount = int(median * rng.uniform(1.0, 2.5)) if index % 4 == 0 else int(median * rng.uniform(4, 9))
                append(account, burst + timedelta(minutes=rng.randrange(26)), amount,
                       beneficiary, "web" if index % 4 else channel, "coordinated")
            for index, account in enumerate(rng.sample(names, min(9, accounts))):
                median, hour, channel, _ = habits[account]
                append(account, start + timedelta(days=index % days, hours=hour),
                       int(median * rng.uniform(.95, 5)), f"ISOLATED-{index}", channel, "isolated")
            for account in rng.sample(names, min(14, accounts)):
                median, _, channel, _ = habits[account]
                append(account, burst + timedelta(minutes=rng.randrange(50)),
                       int(median * rng.uniform(1.3, 5)), "PUBLIC-00", channel)
            for account in rng.sample(names, min(4, accounts)):
                median, hour, channel, _ = habits[account]
                append(account, start + timedelta(days=1, hours=hour), int(median),
                       "SHARED-17", channel)
        return tuple(sorted(events, key=lambda event: (event.timestamp, event.id))), labels

    reference, _ = partition("reference", 0, 90, history, seed * 10 + 1)
    train, _ = partition("train", 90, 28, per_split, seed * 10 + 2)
    validation, _ = partition("validation", 118, 14, per_split, seed * 10 + 3)
    demo, demo_labels = partition("demo", 132, 7, live_per_account, seed * 10 + 4, live=True)
    evaluation, evaluation_labels = partition("evaluation", 139, 7, live_per_account, seed * 10 + 5, live=True)
    return Dataset(cohorts, reference, train, validation, demo, evaluation), demo_labels, evaluation_labels
