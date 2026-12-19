"""Produit le flux bancaire synthétique et reproductible utilisé par les scénarios de base."""

from datetime import datetime, timedelta, timezone
from random import Random


def generate(seed: int, accounts: int, transactions: int):
    """Génère des transactions ordonnées dont les valeurs dépendent de la graine du scénario."""

    random = Random(seed)
    epoch = datetime(2026, 1, 1, tzinfo=timezone.utc)
    for sequence in range(1, transactions + 1):
        account = random.randrange(1, accounts + 1)
        yield (
            sequence,
            f"ACC-{account:05d}",
            (epoch + timedelta(seconds=sequence)).isoformat(),
            random.randint(500, 100_000),
            random.choice(("mobile", "web", "branch")),
            f"BEN-{random.randint(1, max(1, accounts // 5)):05d}",
        )
