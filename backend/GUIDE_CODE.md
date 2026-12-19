# Lire et présenter le code de JARVIS Banking Shield

JARVIS Banking Shield est un backend de démonstration bancaire sur données synthétiques. Il associe une détection d’anomalies, un graphe de risque et un agent qui propose des interventions sous le contrôle d’une politique déterministe. Tous les rejeux et toutes les opérations restent simulés.

## Organisation du backend

| Module | Responsabilité | Points d’entrée utiles |
|---|---|---|
| [api.py](jarvis/api.py) | Assemble FastAPI, le démarrage SQLite, les routes locales et le flux des transactions de base. | `create_app`, `/scenarios` |
| [simulator.py](jarvis/simulator.py) | Génère le flux synthétique des scénarios de base à partir d’une graine. | `generate` |
| [datasets.py](jarvis/datasets.py) | Produit les partitions chronologiques de la détection. Les étiquettes sont fournies séparément pour la simulation et l’évaluation. | `Event`, `Dataset`, `build_dataset`, `build_labeled_dataset` |
| [detection.py](jarvis/detection.py) | Construit les profils, entraîne Isolation Forest et explique chaque score d’atypicité. | `Profile`, `Detector.analyze` |
| [correlation.py](jarvis/correlation.py) | Regroupe les anomalies de l’analyse historique autour d’un bénéficiaire rare et de transactions rapprochées. | `correlate` |
| [analysis.py](jarvis/analysis.py) | Enchaîne détection, corrélation et enregistrement de l’analyse de démonstration. | `analyze`, `run_demo` |
| [analysis_api.py](jarvis/analysis_api.py) | Expose les analyses, les anomalies, leurs facteurs et les campagnes via un contrat public stable. | `analysis_routes`, `/analyses` |
| [shield_scenario.py](jarvis/shield_scenario.py) | Prépare le rejeu enrichi, les appareils synthétiques et les réponses simulées à la vérification. | `inputs` |
| [shield.py](jarvis/shield.py) | Joue les transactions dans l’ordre, calcule l’exposition, produit le graphe et contrôle les interventions. | `replay`, `exposure`, `graph_at`, `Policies.request` |
| [shield_api.py](jarvis/shield_api.py) | Expose les rejeux du bouclier, les graphes à une date donnée, les expositions et les décisions. | `shield_routes`, `/shield/runs` |
| [agent.py](jarvis/agent.py) | Orchestre les outils, l’adaptateur LLM, le fallback et la production des rapports. | `Agent.run`, `Agent.cycle`, `Agent.observe`, `ChatCompletions`, `catalog` |
| [agent_api.py](jarvis/agent_api.py) | Lance et arrête les rejeux de l’agent et restitue leur journal, notamment en SSE. | `agent_routes`, `/agent/runs` |
| [approvals.py](jarvis/approvals.py) | Gère l’autorisation SOC, l’échéance de la demande et la revérification avant exécution. | `require_soc`, `review` |
| [store.py](jarvis/store.py) | Centralise le schéma SQLite, les connexions et la création idempotente des scénarios. | `connect`, `initialize`, `create_scenario` |
| [evaluate.py](jarvis/evaluate.py) | Mesure la qualité du détecteur avec les étiquettes de référence. | `evaluate` |
| [evaluate_shield.py](jarvis/evaluate_shield.py) | Compare la défense réactive et le bouclier. | `compare`, `metrics` |
| [evaluate_agent.py](jarvis/evaluate_agent.py) | Compare les bras A/B/C et isole expérimentalement les effets du budget, de la sélection et de l’autorisation critique. | `compare`, `differences` |
| [llm_probe.py](jarvis/llm_probe.py) | Vérifie un appel d’outil auprès du fournisseur configuré sans demander d’intervention. | `main` |

Le dossier [tests](tests) regroupe la couverture du simulateur, de la détection, des politiques, des approbations et de l’API.

## Parcours d’une transaction

1. **Génération.** La graine rend reproductibles les comptes, leurs habitudes et les événements. Le scénario enrichi fournit aussi des signaux d’appareil et des réponses simulées à la vérification. Les étiquettes servent à distinguer les faits synthétiques lors de l’évaluation.
2. **Profil.** `Profile` résume les usages de référence. `Detector.features` calcule les écarts de montant, de bénéficiaire, de canal, d’horaire et de cadence. Si l’historique individuel est trop court, le détecteur peut utiliser le profil de cohorte ou le profil global. La cadence ne regarde que les événements d’horodatage strictement antérieur.
3. **Détection.** Isolation Forest apprend à situer les transactions par rapport à l’entraînement. `Detector.ranks` convertit le score en rang empirique d’atypicité. Le seuil provient de la validation et les facteurs explicatifs restent accessibles dans l’API.
4. **Campagne.** L’analyse de base utilise le bénéficiaire rare et la proximité temporelle. Dans le rejeu du bouclier, la campagne exige également une corroboration par un appareil partagé. Le moteur enregistre les éléments disponibles au moment de la confirmation.
5. **Exposition.** `shield.exposure` combine la pertinence, la rareté et la récence des preuves. Il garde le lien le plus fort par famille pour limiter la redondance. L’indice met en relation un compte et une campagne. `graph_at` restitue les nœuds et relations disponibles à la date demandée.
6. **Décision.** La politique contrôle la portée, les preuves, le niveau demandé et les échéances. Elle peut appliquer une surveillance ou une vérification supplémentaire. Le rejeu applique les expirations avant de traiter l’opération suivante. Une vérification réussie peut entraîner le retrait de la protection.
7. **Résultat.** L’agent journalise la transaction, la décision et l’effet simulé. Le rapport associe le résultat à la décision ou à la demande SOC correspondante. Il sépare les faits observés, les hypothèses et les recommandations.

## Agent, sécurité et restitution

- **Orchestration.** Lors de la confirmation d’une campagne, `Agent.cycle` prépare le contexte et lance le dialogue avec les outils. Le catalogue définit les schémas et permissions. Le LLM peut consulter la campagne, le graphe, les expositions et un profil, puis proposer une protection. En fallback, le code utilise ces mêmes outils avec un classement déterministe. Le journal indique le mode d’exécution.
- **Autonomie bornée.** Les arguments d’outils sont validés. Le cycle et le fournisseur ont des budgets. La politique décide des interventions et consigne le résultat. Les réponses d’outils fournissent des données au LLM et restent soumises à cette frontière.
- **Validation SOC.** Une suspension exige les critères de la transaction courante et des preuves corroborantes. En rejeu interactif, une demande admissible peut attendre une décision SOC authentifiée. Après accord, la politique contrôle à nouveau l’éligibilité. L’exposition seule ne permet jamais de suspendre une transaction.
- **Persistance et SSE.** SQLite conserve les événements ordonnés, les résultats et les demandes SOC. L’API SSE relit ces événements par identifiant croissant. Le frontend peut reprendre au dernier identifiant reçu et fermer le flux à l’événement de fin. L’horloge simulée date les transactions. L’échéance de validation humaine suit le temps réel.
- **Comparaisons.** Les bras de l’évaluation rejouent les mêmes observations. Les étiquettes sont rapprochées des résultats après le rejeu. L’autorisation critique partagée du diagnostic A/B/C appartient uniquement au banc d’essai hors API.

## Parcours conseillé pour une présentation

1. Ouvrir `Detector.analyze` pour expliquer la différence entre un rang d’atypicité et une fraude établie.
2. Montrer `shield.replay`, puis `exposure` et `graph_at` pour expliquer quand une campagne et une exposition deviennent observables.
3. Suivre `Agent.cycle` jusqu’à `Policies.request`, puis `approvals.review` pour montrer où s’arrêtent les permissions du LLM et où intervient le SOC.
4. Ouvrir `Agent.run` et `agent_api.agent_routes` pour suivre la décision jusqu’au rapport puis au flux SSE.
5. Utiliser [MANUAL_TESTS.md](MANUAL_TESTS.md) pour la recette, [API_CONTRACT.md](API_CONTRACT.md) pour les formats frontend et [TESTING.md](TESTING.md) pour la lecture des mesures.

Les variables locales descriptives peuvent être en français. Les noms d’interfaces, champs JSON, schémas, événements, outils, identifiants persistés et conventions techniques comme SSE, LLM, score et fallback conservent leur forme existante.
