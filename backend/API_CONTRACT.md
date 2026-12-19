# Contrat API local

Base URL `http://127.0.0.1:8000`. Schéma généré dans [openapi.json](openapi.json) et servi sur `GET /openapi.json`. Toutes les dates sont ISO 8601 UTC en sortie, avec `Z` ou `+00:00`. Les entrées `at` exigent un fuseau et incluent l’instant demandé. Les montants sont des entiers `amount_minor` en unités mineures d’une monnaie de simulation sans code ISO. Les identifiants sont des chaînes opaques.

| Méthode et route | Entrée | Réponse 200 |
|---|---|---|
| GET /health | — | `{"status":"ok","mode":"simulation"}` |
| POST /scenarios | JSON `seed, account_count, transaction_count` entiers facultatifs, défauts 42/1000/2000 | Entrée résolue et `id` |
| GET /scenarios/{id}/transactions | `after=0` (séquence), `limit=100` (1–500) | Liste de transactions |
| GET /scenarios/{id}/stream | `after=0`, `interval_ms=100` (0–5000), en-tête `Last-Event-ID` facultatif | SSE fini |
| POST /analyses | `seed, accounts, history, per_split, live_per_account` entiers, défauts 42/1000/36/4/2 | `{"run_id":"…"}` |
| GET /analyses/{run_id} | — | `run_id, config, model_version, partition` |
| GET /analyses/{run_id}/detections | `after=0` (séquence), `limit=100` (1–500) | Liste d’anomalies avec séquence |
| GET /analyses/{run_id}/detections/{event_id} | — | Résultat d’analyse sans séquence |
| GET /analyses/{run_id}/campaigns | — | Liste de campagnes phase 2 avec chronologie, preuves et relations |
| POST /shield/runs | Même JSON que /analyses, avec 30 à 3 000 comptes | `run_id, algorithm_version, as_of` |
| GET /shield/runs/{run_id}/campaigns | `at` facultatif | Objet `campaigns` contenant une liste |
| GET /shield/runs/{run_id}/campaigns/{campaign_id}/graph | `at` facultatif | Objet `campaign, nodes, relations` |
| GET /shield/runs/{run_id}/campaigns/{campaign_id}/exposures | `at`, `status` facultatifs | Dernière évaluation par compte à l’instant demandé |
| GET /shield/runs/{run_id}/decisions | `at`, `account_id` facultatifs | Journal de décisions |
| GET /shield/runs/{run_id}/outcomes | `at`, `account_id`, `after=0` (décalage dans la liste filtrée), `limit=100` (1–500) | Liste d’opérations et résultats |

Les POST sont idempotents pour une configuration et une version identiques. Ils attendent la fin du calcul. En phase 3, `at` omis restitue la fin du rejeu. L’API répond 404 pour un identifiant absent ou une campagne encore inconnue à `at`, 422 pour une entrée invalide et 500 pour une défaillance interne. Les erreurs déclarées ont un champ `detail` chaîne ou une liste d’erreurs de validation.

## SSE phase 1

```text
id: 1
event: transaction
data: {"sequence":1,"account_id":"ACC-00001","occurred_at":"2026-01-01T00:00:01+00:00","amount_minor":1800,"channel":"mobile","beneficiary_id":"BEN-00001"}

event: complete
data: {}
```

Fermer le client à `complete`. En reprise, le serveur utilise le plus grand curseur entre `after` et `Last-Event-ID`. Le bouclier expose des instantanés HTTP.

## Types et exemples

Les exemples ci-dessous sont des fixtures d’intégration. Les types complets et les champs nullables des nouveaux objets sont décrits par OpenAPI.

```json
{"event_id":"demo-0001981","account_id":"ACC-00624","occurred_at":"2025-05-16T02:03:00Z","amount_minor":282747,"beneficiary_id":"SHARED-17","channel":"web","score":0.993762,"threshold":0.965319,"suspect":true,"factors":[{"feature":"écart du montant","value":5.1004,"observed":282747,"profile_reference":34473}],"profile":"compte:ACC-00624:v1","model_version":"isolation-forest-v1/sklearn-1.9.1","explanation":"À examiner","incident_status":"campaign_candidate"}
```

```json
{
  "campaign":{"campaign_id":"S-example","confirmed_at":"2025-05-16T02:06:00Z","confidence_index":0.8,"evidence_ids":["tx-1","tx-2","tx-3"]},
  "nodes":[{"id":"account:ACC-00001","type":"account","observed_at":"2025-05-16T02:03:00Z"},{"id":"transaction:tx-1","type":"transaction","observed_at":"2025-05-16T02:03:00Z"}],
  "relations":[{"id":"tx-1:initiated","type":"initiated","source":"account:ACC-00001","destination":"transaction:tx-1","observed_at":"2025-05-16T02:03:00Z","weight":1,"provenance":"synthetic_event","evidence":{"event_id":"tx-1","account_id":"ACC-00001","occurred_at":"2025-05-16T02:03:00Z","amount_minor":1800,"beneficiary_id":"SHARED-17","device_id":"D-17","score":0.99}}]
}
```

```json
{"account_id":"ACC-00005","campaign_id":"S-example","index":0.24,"level":"moderate","status":"exposed","contributions":[],"reason":"Lien direct à examiner","evaluated_at":"2025-05-16T02:06:00Z","algorithm_version":"shield-v1"}
```

```json
{"id":"P-example","account_id":"ACC-00005","campaign_id":"S-example","transaction_id":null,"level":"high","action":"challenge","status":"applied","actor":"simulation_engine","reason":"Exposition multifacteur","evidence_ids":["tx-1","tx-2"],"occurred_at":"2025-05-16T02:06:00Z","expires_at":"2025-05-16T03:36:00Z","duration_seconds":5400,"protection_id":null}
```

- Canaux `mobile | web | branch`. Statuts anomalies `below_threshold | uncorrelated_anomaly | anomaly_with_common_beneficiary | campaign_candidate`.
- Niveaux `low | moderate | high | critical`. Statuts d’exposition `incident | exposed | unaffected`. Les contributions sont des liens directs `beneficiary | device`.
- Actions `normal | monitor | challenge | suspend | expire | release`. Statuts de décision `applied | denied | expired | released`. Le journal conserve l’application initiale et écrit un événement distinct à l’expiration ou au retrait.
- Résultats `completed | challenge_failed | suspended`. Vérification `passed | failed | not_requested`.
- CORS accepte par défaut les origines exactes `http://localhost:5173` et `http://127.0.0.1:5173`, avec GET, POST et prévol. Aucun cookie cross-origin. Configurer `JARVIS_CORS_ORIGINS` pour un port local différent.

Les interfaces d’approbation humaine durable et de contrôle bancaire réel restent futures. L’API de l’agent déclenche uniquement un rejeu synthétique. Les protections sont décidées dans ce rejeu.

### Extensions 4.1

- `GET /scenarios/{scenario_id}/accounts?after=ACC-00002&limit=100` retourne une liste `[{"account_id":"ACC-00003"}]`. Le curseur est exclusif et `limit` est borné de 1 à 500.
- `POST /agent/runs` accepte `human_review: true` en option. Le rejeu attend au plus 60 secondes sur sa première intervention critique interactive. Les autres interventions critiques restent soumises au refus automatique. 503 si le secret SOC local est absent.
- `GET /agent/runs/{run_id}/approvals` liste les décisions SOC. `POST /agent/runs/{run_id}/approvals/{approval_id}/approve` et `/refuse` exigent `Authorization: Bearer <secret SOC>`. Codes 401 sans autorisation, 404 pour une demande inconnue, 409 pour une transition devenue indisponible, 503 si le secret est absent. Répéter une décision identique est idempotent.
- Champs d’approbation `id, run_id, state, expires_unix, account_id, transaction_id, reason, expected_effect, duration_seconds, evidence, reviewer`. `expires_unix` est en secondes Unix et représente l’échéance murale. Les dates des preuves restent à l’horloge simulée. États `pending | approved | refused | expired | executed | execution_failed`.
- Nouveaux événements SSE `transactions` (lot ordonné `items` de résultats), `risk_snapshot` (graphe, expositions et instant `at`), `approval` (demande et état) et `indicators` (compteurs du rejeu). Les décisions d’application, retrait et expiration permettent de projeter les protections actives. `Authorization` est accepté en prévol pour les origines locales configurées.
- Convention monétaire précisée pour tous les endpoints : `amount_minor` représente des centièmes de SIM, unité fictive sans code ISO. Aucun champ de réponse historique n’a été retiré.
- Les rapports agentiques ajoutent `facts.approvals` (liste des demandes SOC liées à la campagne). `facts.outcomes` inclut les transactions reliées par une décision ou une demande SOC, y compris une opération terminée après refus. Le motif de décision `Approbation SOC requise` s’applique lorsque la transaction satisfait déjà les critères critiques. Les structures et routes OpenAPI restent compatibles.

## JARVIS · Phase 4

| Méthode et route | Requête | Réponse |
|---|---|---|
| GET /agent/tools | — | Catalogue, permissions et schémas JSON d’entrée et de sortie |
| POST /agent/runs | Configuration `/shield/runs` et `mode` facultatif, `fallback` par défaut | 202, état du rejeu. 409 si JARVIS exécute déjà un rejeu |
| GET /agent/runs/{run_id} | — | État du rejeu |
| POST /agent/runs/{run_id}/stop | — | État, avec `stopped=true` tant que la demande d’arrêt est active |
| GET /agent/runs/{run_id}/events | `after=0`, `kind` facultatif | Jusqu’à 200 événements par ordre croissant |
| GET /agent/runs/{run_id}/stream | `after=0`, en-tête `Last-Event-ID` facultatif | SSE. Le serveur choisit le plus grand curseur |

L’état a la forme `{"id":"…","status":"running","mode":"fallback","stopped":false}`. Les états possibles sont `running | complete | failed | stopped`. Le mode `llm` désigne un cycle avec fournisseur. Une dégradation émet `degraded` et les événements suivants portent `fallback`.

```text
id: 17
event: agent
data: {"sequence":17,"kind":"plan","mode":"fallback","payload":{"campaign_id":"S-example","stage":"proposed","proposals":[{"account_id":"ACC-00001","level":"high"}]}}

event: complete
data: {"status":"complete"}
```

Fermer le flux à réception de `complete`. Les identifiants de séquence peuvent être discontinus. Toute lecture d’un rejeu inconnu renvoie 404, et un curseur ou une requête invalide renvoie 422.

| `kind` | Contenu de `payload` |
|---|---|
| `observation` | Détection enrichie, même structure que les anomalies de phase 2 |
| `alert` | `recipient` et `campaign` |
| `plan` | `campaign_id, stage, proposals` et, au bilan, `accounts_protected` |
| `tool` | `name, result` selon les schémas du catalogue, ou refus avec `status, reason` |
| `decision`, `outcome` | Structures `Decision` et `Outcome` du bouclier |
| `review` | Résultat d’une réévaluation, preuve et motif lorsque disponibles |
| `report` | `campaign_id, facts, hypotheses, risks, recommendations` |
| `notification` | `account_id, event_id, previous_event_id, reason, message` |
| `degraded`, `error` | `reason` |
