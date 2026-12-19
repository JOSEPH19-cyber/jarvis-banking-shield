"""Évalue l’atypicité des transactions à partir des profils et des seuls événements observables."""

from bisect import bisect_left, bisect_right
from collections import Counter, defaultdict
from datetime import timedelta
from math import expm1, log1p, sqrt
from statistics import median

from sklearn import __version__ as sklearn_version
from sklearn.ensemble import IsolationForest

MODEL_VERSION = f"isolation-forest-v1/sklearn-{sklearn_version}"
FACTOR_NAMES = (
    "écart du montant (échelle logarithmique)",
    "bénéficiaire peu fréquent",
    "canal peu fréquent",
    "horaire peu fréquent",
    "écart à la cadence quotidienne",
)


class Profile:
    """Résume les habitudes d’un compte ou d’un groupe à partir des données de référence."""

    def __init__(self, identifier, events, members, pooled=False):
        self.identifier = identifier
        montants_log = [log1p(event.amount_minor) for event in events]
        self.amount = median(montants_log) if montants_log else 0
        self.spread = max(.25, median([abs(value - self.amount) for value in montants_log])) if montants_log else 1
        self.size = len(events)
        self.pooled = pooled
        self.beneficiaries = Counter(self.beneficiary(event) for event in events)
        self.channels = Counter(event.channel for event in events)
        self.hours = Counter(event.timestamp.hour // 3 for event in events)
        self.daily = self.size / (90 * members)

    def beneficiary(self, event):
        if self.pooled and event.beneficiary.startswith(f"{event.account}-B"):
            return "habituel-prive"
        return event.beneficiary

    def features(self, event, recent):
        """Transforme les écarts de montant, de cadence et d’usage en attributs numériques."""

        return [
            abs(log1p(event.amount_minor) - self.amount) / self.spread,
            1 - sqrt(self.beneficiaries[self.beneficiary(event)] / max(1, self.size)),
            1 - sqrt(self.channels[event.channel] / max(1, self.size)),
            1 - sqrt(self.hours[event.timestamp.hour // 3] / max(1, self.size)),
            abs(recent - self.daily) / (1 + self.daily),
        ]

    def observations(self, event, recent):
        return [
            (event.amount_minor, round(expm1(self.amount))),
            (event.beneficiary, self.beneficiaries[self.beneficiary(event)]),
            (event.channel, self.channels[event.channel]),
            (event.timestamp.hour, self.hours[event.timestamp.hour // 3]),
            (recent, round(self.daily, 3)),
        ]


class Detector:
    """Apprend les profils et utilise Isolation Forest pour situer chaque transaction."""

    def __init__(self, cohorts, reference, train, validation, seed):
        historique_par_compte = defaultdict(list)
        historique_par_cohorte = defaultdict(list)
        for event in reference:
            historique_par_compte[event.account].append(event)
            historique_par_cohorte[cohorts[event.account]].append(event)
        self.cohorts = cohorts
        self.profiles = {}
        for account, events in historique_par_compte.items():
            if len(events) >= 12:
                self.profiles[account] = Profile(f"compte:{account}:v1", events, 1)
        self.grouped = {cohort: Profile(f"cohorte:{cohort}:v1", events, count, pooled=True)
                        for cohort, count in Counter(cohorts.values()).items()
                        if (events := historique_par_cohorte[cohort])}
        self.global_profile = Profile("global:v1", reference, max(1, len(cohorts)), pooled=True)
        self.model = IsolationForest(n_estimators=100, random_state=seed, n_jobs=1)
        _, attributs_entrainement, _ = self.features(train, reference)
        self.model.fit(attributs_entrainement)
        self.reference_scores = sorted(-self.model.score_samples(attributs_entrainement))
        _, attributs_validation, _ = self.features(validation, (*reference, *train))
        scores = sorted(self.ranks(attributs_validation))
        # Le seuil est fixé sur la validation avant de consulter les étiquettes d’évaluation.
        self.threshold = scores[int(.96 * (len(scores) - 1))]

    def features(self, events, prior):
        """Construit les attributs en limitant le calcul de cadence au passé de chaque événement."""

        profiles, features, cadences = [], [], []
        horaires_par_compte = defaultdict(list)
        for event in (*prior, *events):
            horaires_par_compte[event.account].append(event.timestamp)
        for horaires in horaires_par_compte.values():
            horaires.sort()
        for event in events:
            profile = self.profiles.get(event.account) or self.grouped.get(
                self.cohorts.get(event.account), self.global_profile
            )
            horaires = horaires_par_compte[event.account]
            instant = event.timestamp
            # La borne gauche exclut les événements simultanés et futurs de la cadence.
            nombre_recent = bisect_left(horaires, instant) - bisect_left(horaires, instant - timedelta(days=1))
            profiles.append(profile)
            features.append(profile.features(event, nombre_recent))
            cadences.append(nombre_recent)
        return profiles, features, cadences

    def ranks(self, features):
        """Convertit les scores du modèle en rangs empiriques dans la distribution de référence."""

        return [bisect_right(self.reference_scores, score) / len(self.reference_scores)
                for score in -self.model.score_samples(features)]

    def analyze(self, events, prior):
        """Associe à chaque score les facteurs observables utiles à son interprétation."""

        profiles, features, frequencies = self.features(events, prior)
        transactions_notees = zip(events, profiles, features, frequencies, self.ranks(features))
        for event, profile, values, recent, score in transactions_notees:
            ecarts_ponderes = (values[0] / 3, *values[1:4], values[4])
            indices_principaux = sorted(range(len(values)), key=lambda i: ecarts_ponderes[i], reverse=True)[:3]
            observations = profile.observations(event, recent)
            factors = [{"feature": FACTOR_NAMES[i], "value": round(values[i], 4),
                        "observed": observations[i][0], "profile_reference": observations[i][1]}
                       for i in indices_principaux]
            au_dessus_du_seuil = score >= self.threshold
            yield {
                "event_id": event.id, "account_id": event.account,
                "occurred_at": event.timestamp.isoformat(), "amount_minor": event.amount_minor,
                "beneficiary_id": event.beneficiary, "channel": event.channel,
                "score": score, "threshold": self.threshold, "suspect": au_dessus_du_seuil,
                "factors": factors, "profile": profile.identifier, "model_version": MODEL_VERSION,
                "explanation": ("À examiner" if au_dessus_du_seuil else "Sous le seuil") + " · "
                + ", ".join(factor["feature"] for factor in factors)
                + " · Rang d’atypicité, sans verdict de fraude.",
            }
