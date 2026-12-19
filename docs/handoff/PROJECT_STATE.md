# État vérifié du projet JARVIS Banking Shield

Audit réalisé le 19 décembre 2026 par Claude Code sur le dépôt `JOSEPH19-cyber/jarvis-banking-shield`, branche `feat/integration-backend`, commit `f45818828ac529a58628497ea75358c05b2dae1a`. Aucun fichier de code n'a été modifié pendant l'audit.

## 1. Résumé

JARVIS est un prototype de cyber-résilience bancaire sur données entièrement synthétiques. Il comprend un backend FastAPI (détection Isolation Forest, corrélation de campagnes, Predictive Shield par graphe, agent JARVIS avec secours déterministe, approbation SOC) et une console React aux couleurs Rawbank.

Ce qui fonctionne réellement, vérifié pendant l'audit :

- les 22 tests backend passent ;
- le frontend compile (`tsc -b`) et se construit (`vite build`) sans erreur ;
- un rejeu JARVIS complet passe par l'API et le flux SSE, et s'affiche dans la console en mode `api` (parcours navigateur sans erreur console ni requête échouée) ;
- l'approbation SOC fonctionne de bout en bout : 401 sans jeton, `pending → approved → executed` avec jeton, aucune double exécution.

Limites principales :

- le rejeu se termine en environ une seconde, donc la console n'a rien de progressif à montrer ;
- plusieurs indicateurs de la console sont trompeurs (section 6) ;
- le mode `mock` (simulateur intégré au frontend) est le mode par défaut, alors qu'il ne consulte pas le backend ;
- le backend n'a aucune authentification hormis la décision SOC, et les rôles de l'interface sont purement locaux ;
- aucun test frontend n'existe ;
- la page Performances est vide en mode `api`.

## 2. Architecture

```
Navigateur (React 18, Vite 5, port 5173)
  │  mode "mock"  → src/mocks/engine.ts (simulateur 100 % frontend, aucun appel réseau)
  │  mode "api"   → src/api/httpService.ts
  │                   ├─ REST  : /health, /agent/tools, /agent/runs, /agent/runs/{id}, /stop, /approvals/{id}/{decision}
  │                   └─ SSE   : /agent/runs/{id}/stream  → src/api/backend/projection.ts (rejoue le journal en modèles d'interface)
  ▼
FastAPI (Uvicorn, un seul worker, 127.0.0.1:8000)
  jarvis/api.py ─ assemble les routeurs, CORS boucle locale, cycle de vie SQLite
  ├─ jarvis/agent_api.py + agent.py      Agent JARVIS (outils, LLM optionnel, secours déterministe)
  ├─ jarvis/approvals.py                 Approbation SOC (Bearer JARVIS_SOC_TOKEN, 60 s)
  ├─ jarvis/shield_api.py + shield.py    Predictive Shield (rejeu, exposition, politiques, graphe NetworkX)
  ├─ jarvis/analysis_api.py + analysis.py + detection.py + correlation.py   Détection et corrélation (phase 2)
  ├─ jarvis/datasets.py + shield_scenario.py   Générateurs synthétiques étiquetés (étiquettes réservées aux évaluateurs)
  ├─ jarvis/simulator.py + store.py      Scénarios de base (phase 1) et schéma SQLite
  └─ jarvis/evaluate*.py, llm_probe.py   Outils hors API (métriques, sonde LLM)
  ▼
SQLite (fichier JARVIS_DB, défaut var/demo.sqlite3)
```

Le frontend n'utilise que la famille `/agent/*` et `/health`. Les routes `/scenarios`, `/analyses` et `/shield/runs` existent, sont testées, mais ne sont appelées par aucun écran.

## 3. Arborescence utile

```
README.md                      Démarrage global (PowerShell)
.gitignore                     node_modules, dist, .env, *.zip, *.tsbuildinfo...
backend/
  pyproject.toml               Dépendances Python
  .env.example                 Variables (sans valeurs secrètes)
  AGENTS.md DECISIONS.md PROGRESS.md ARCHITECTURE.md TESTING.md MANUAL_TESTS.md GUIDE_CODE.md
  API_CONTRACT.md openapi.json Contrat (openapi.json conforme à l'application : 24 routes, schémas identiques)
  jarvis/                      Code (18 modules)
  tests/                       6 fichiers, 22 tests
frontend/
  package.json package-lock.json vite.config.ts tailwind.config.js tsconfig.json .env.example
  src/api/                     service.ts (contrat), httpService.ts, mockService.ts, streamManager.ts, config.ts, queryKeys.ts
  src/api/backend/             types.ts (types « fil » du backend), projection.ts (journal → modèles d'interface)
  src/mocks/engine.ts          Simulateur frontend (1 585 lignes)
  src/pages/                   13 pages (11 espaces + détails campagne / rapport)
  src/components/ src/features/ src/layouts/ src/routes/ src/types/ src/utils/
docs/handoff/                  Présents documents de passation
```

## 4. Technologies et versions vérifiées

| Élément | Déclaré | Observé pendant l'audit |
|---|---|---|
| Python | `>=3.11` | 3.13.18 (audit), 3.13.0 (venv du poste) |
| FastAPI | `>=0.115,<0.116` | 0.115.14 |
| Pydantic | `>=2,<3` | 2.14.4 |
| Uvicorn | `>=0.34,<0.35` | 0.34.3 |
| scikit-learn | `>=1.7,<2` | 1.10.0 (références TESTING.md : 1.9.1, résultats identiques) |
| NetworkX | `>=3.4,<4` | 3.7 |
| pytest / httpx (extra `test`) | `>=8,<10` / `>=0.28,<0.29` | 9.2.0 / 0.28.1 |
| Node / npm | non fixé | 22.23.5 / 10.9.9 |
| TypeScript | `~5.6.3` | 5.6.3 |
| Vite | `^5.4.11` | 5.4.21 |
| React / Router / React Query | 18.3 / 6.28 / 5.62 | 18.3.1 / 6.30.6 / 5.108.8 |
| Cytoscape / Recharts / Framer Motion / Tailwind | 3.30.4 / 2.13 / 11.11 / 3.4 | 3.30.4 / 2.15.4 / 11.18.2 / 3.4.19 |

Aucune dépendance payante. Aucun fournisseur LLM n'est requis.

## 5. Base de données

SQLite, un fichier défini par `JARVIS_DB` (défaut `var/demo.sqlite3`, relatif au dossier de lancement). Le schéma est créé au démarrage par `store.initialize` (`CREATE TABLE IF NOT EXISTS`), sans outil de migration. Aucune migration n'est nécessaire pour la version actuelle.

| Table | Rôle |
|---|---|
| `scenarios`, `accounts`, `transactions` | Scénarios de base phase 1, identifiant `v1-{graine}-{comptes}-{transactions}`, création idempotente |
| `analysis_runs`, `detections`, `campaigns` | Lots de détection phase 2, identifiant SHA-256 de la configuration |
| `shield_runs` | Rejeux du bouclier persistés comme documents JSON immuables |
| `agent_runs` | Rejeux JARVIS. Index unique partiel : un seul rejeu `running` à la fois (409 sinon) |
| `agent_events` | Journal agentique ordonné (`sequence` autoincrémentée), source du SSE |
| `approvals` | Demandes SOC (`pending`, `approved`, `refused`, `expired`, `executed`, `execution_failed`) |

Au démarrage, les rejeux `running` passent en `failed` et les approbations ouvertes en `expired`. Aucune purge automatique : la base du poste d'intégration fait 26 Mo (`backend/var/dev.sqlite3`).

## 6. Inventaire des fonctionnalités

Statuts : Fonctionnelle et testée · Implémentée mais non testée · Partiellement fonctionnelle · Simulée ou mockée · Non implémentée · Défaillante. « Vérifié » signifie observé pendant l'audit ; les numéros de tâches renvoient à PARALLEL_WORK_PLAN.md.

| Fonctionnalité | État | Fichiers | Routes | Tests | Problèmes connus | Reste à faire |
|---|---|---|---|---|---|---|
| Authentification et sessions | Non implémentée | aucun | aucune | aucun | Aucune session, aucun compte utilisateur. Seule la décision SOC exige un Bearer. | Décider du périmètre (A3) |
| Rôles analyste SOC, responsable de sécurité, administrateur | Simulée ou mockée | `frontend/src/features/simulation/roles.tsx`, `layouts/Topbar.tsx` | aucune | aucun | Rôle choisi librement dans un menu et stocké en `localStorage`, aucune vérification serveur | Documenter comme démonstration ; contrôle serveur optionnel (A3) |
| Permissions et contrôles d'accès | Partiellement fonctionnelle | `approvals.py` (`require_soc`), `roles.tsx` | `POST /agent/runs/{id}/approvals/{aid}/{decision}` | `test_approvals.py` (3 tests) | `POST /agent/runs` et `/stop` ouverts à tout client local. L'administrateur saisit le secret mais seul le responsable valide. | A3, B5 |
| Tableau de bord (Vue d'ensemble) | Partiellement fonctionnelle | `pages/OverviewPage.tsx`, `projection.ts` | SSE agent | aucun test frontend ; parcours navigateur de l'audit | « Montant frauduleux évité » additionne toutes les opérations non exécutées sans étiquette de fraude. « Modèle IA disponible » affiché en mode secours. | B2 |
| Simulation bancaire (rejeu JARVIS) | Fonctionnelle et testée | `agent.py`, `shield.py`, `shield_scenario.py`, `agent_api.py` | `POST /agent/runs`, `GET /agent/runs/{id}`, `POST /stop` | `test_agent.py`, recette API de l'audit | Rejeu complet en environ 1 s, sans rythme observable | B1 |
| Génération des comptes et transactions | Fonctionnelle et testée | `datasets.py`, `shield_scenario.py`, `simulator.py`, `store.py` | `POST /scenarios` (phase 1, non utilisée par l'interface) | `test_detection.py`, `test_store.py` | Données entièrement synthétiques, deux familles de signaux (bénéficiaire, appareil) | aucun |
| Modèle de Machine Learning | Fonctionnelle et testée | `detection.py` | `POST /analyses` (non utilisée par l'interface) | `test_detection.py` (5 tests) | Précision faible (12,7 %) sur la partition d'évaluation synthétique, voir section 7 | aucun pour la démo |
| Variables de détection | Fonctionnelle et testée | `detection.py` (`Profile.features`) | idem | idem | Cinq attributs, aucune variable d'appareil dans le modèle | aucun |
| Entraînement et validation | Fonctionnelle et testée | `datasets.py`, `detection.py` | aucune | `test_detection.py` | Partitions chronologiques disjointes, seuil fixé sur la validation | aucun |
| Seuils de détection | Fonctionnelle et testée | `detection.py`, `shield.py` | aucune | idem | Seuil au quantile 96 % de la validation (0,9707 pour la graine 314159, 0,965 observé en démo graine 42). Seuil critique 0,995 codé en dur des deux côtés (backend et `projection.ts`). | aucun |
| Corrélation de campagnes | Fonctionnelle et testée | `correlation.py` (phase 2), `shield.py` (rejeu) | `GET /analyses/{id}/campaigns`, SSE `alert` | `test_detection.py`, `test_shield.py` | Deux implémentations distinctes (phase 2 sur bénéficiaire seul, rejeu sur bénéficiaire + appareil). L'interface n'utilise que la seconde. | aucun |
| Predictive Shield | Fonctionnelle et testée | `shield.py` (`exposure`, `Policies`, `replay`) | `/shield/runs/*`, SSE `risk_snapshot`, `decision` | `test_shield.py` (6 tests) | aucun bloquant | aucun |
| Analyse par graphes | Fonctionnelle et testée | `shield.py` (`graph_at`, NetworkX), `components/graph/ThreatGraph.tsx` | `GET /shield/runs/{id}/campaigns/{cid}/graph`, SSE `risk_snapshot` | `test_shield.py` ; rendu vérifié dans le navigateur | Les arêtes « Exposition via » de l'interface n'existent pas côté backend (type absent du graphe) | aucun |
| Prédiction des comptes exposés | Fonctionnelle et testée | `shield.py` (`exposure`) | `GET /shield/runs/{id}/campaigns/{cid}/exposures`, SSE | `test_shield.py` | Indice 0–1 côté backend, affiché sur 100 | aucun |
| Agent JARVIS et outils | Fonctionnelle et testée | `agent.py` (`TOOLS`, `Agent.cycle`) | `GET /agent/tools`, SSE `tool`, `plan` | `test_agent.py` (2 tests) | Budget de 5 propositions par campagne | aucun |
| Fonctionnement avec LLM | Implémentée mais non testée | `agent.py` (`ChatCompletions`), `llm_probe.py` | `POST /agent/runs` `mode=llm` | `test_agent.py` utilise un modèle scripté ; aucun fournisseur réel vérifié | Aucun fournisseur configuré ; Ollama/Qwen non requis | A4 |
| Fonctionnement sans LLM (secours) | Fonctionnelle et testée | `agent.py` | `mode=fallback` | `test_agent.py`, recette API | aucun | aucun |
| Protections préventives | Fonctionnelle et testée | `shield.py` (`Policies.request`) | SSE `decision` | `test_shield.py` | Surveillance 45 min, vérification 90 min, une protection active par compte | aucun |
| Suspensions de transactions | Partiellement fonctionnelle | `shield.py`, `approvals.py` | SSE `decision`, `approval` | `test_approvals.py`, `test_shield.py` | Dans le rejeu JARVIS, aucune suspension sans approbation SOC (choix de conception). Sans jeton SOC : 0 transaction suspendue, 5 refus. | Scénario de démonstration (A2) |
| Approbation humaine des actions critiques | Fonctionnelle et testée | `approvals.py`, `pages/CommandCenterPage.tsx`, `features/agent/DecisionCard.tsx` | `GET/POST /agent/runs/{id}/approvals...` | `test_approvals.py` ; parcours navigateur de l'audit | Seule la première intervention critique d'un rejeu est soumise ; délai réel 60 s | B5 (ergonomie des rôles) |
| Alertes SOC | Partiellement fonctionnelle | `agent.py` (`alert`), `projection.ts` (`listAlerts`), `pages/AlertsPage.tsx` | SSE `alert` | aucun test frontend | Gravité calculée par le frontend depuis la confiance ; accusé de réception seulement en mémoire de l'onglet | B2 |
| Notifications clients | Partiellement fonctionnelle | `agent.py` (`observe`) | SSE `notification` | `test_agent.py` (indirect) | Aucune notification dans le rejeu par défaut (graine 42) ; canal toujours vide | B2 (affichage honnête) |
| Rapports | Fonctionnelle et testée | `agent.py` (`run`), `pages/ReportsPage.tsx`, `ReportDetailPage.tsx` | SSE `report` | `test_agent.py` ; rapport ouvert dans le navigateur | Recommandations génériques codées en dur dans `agent.py` | aucun |
| Journaux d'audit | Fonctionnelle et testée | `agent_events`, `GET /agent/runs/{id}/events` | `GET /agent/runs/{id}/events?kind=` | `test_agent.py`, `test_approvals.py` | Pas de purge ; `kind` non validé (filtre simple) | P2 |
| Métriques de performance | Partiellement fonctionnelle | `evaluate.py`, `evaluate_shield.py`, `evaluate_agent.py`, `pages/PerformancePage.tsx` | aucune | évaluateurs exécutés pendant l'audit | Calculées hors API uniquement. Page vide en mode `api`. En mode `mock`, valeurs produites par le simulateur frontend. | A5 puis B6 |
| Centre de démonstration | Partiellement fonctionnelle | `pages/DemoCenterPage.tsx`, `httpService.ts` | `POST /agent/runs`, `/stop` | parcours navigateur | Pas de pause ni de vitesse en mode `api` ; progression invisible (rejeu instantané) | B1 |
| Communication SSE | Fonctionnelle et testée | `agent_api.py` (`stream`), `api/streamManager.ts` | `GET /agent/runs/{id}/stream?after=` | `test_agent.py`, recette (291 événements, `complete`) | Indicateur « Connecté » affiché avant tout rejeu | B2 |
| Persistance | Fonctionnelle et testée | `store.py` | toutes | `test_api.py`, `test_store.py`, `test_agent.py` | Pas de nettoyage ; un seul worker obligatoire | P2 |
| Mode Mock du frontend | Simulée ou mockée | `src/mocks/engine.ts`, `api/mockService.ts` | aucune | aucun | Mode par défaut (`VITE_DATA_MODE=mock`). Toutes les valeurs sont simulées par le navigateur et ne viennent pas du backend. Badge « Données simulées » affiché. | A2 (démarrage en mode API) |

## 7. Intelligence artificielle

Il faut distinguer quatre composants. L'algorithme de détection ne voit jamais le graphe. Le graphe ne décide rien. Le LLM ne fait que proposer. Le moteur de politiques décide.

**Algorithme de détection.** `sklearn.ensemble.IsolationForest` (100 arbres, `random_state` = graine), version `isolation-forest-v1/sklearn-<version>`.

- Attributs (`detection.py`, `Profile.features`) :
  1. écart robuste du logarithme du montant au profil ;
  2. rareté du bénéficiaire ;
  3. rareté du canal ;
  4. rareté de la tranche horaire de 3 h ;
  5. écart entre le nombre d'opérations des 24 dernières heures et la cadence quotidienne de référence.
- Profils :
  - profil par compte à partir de 12 opérations de référence ;
  - sinon, profil de cohorte (quotidien, familial, professionnel) ;
  - sinon, profil global.
- Données : générateur synthétique `datasets.py`, sans aucune donnée Rawbank. Partitions chronologiques disjointes : référence (90 j), entraînement (28 j), validation (14 j), démonstration (7 j), évaluation (7 j).
- Score : rang empirique du score d'anomalie dans la distribution d'entraînement (0 à 1). Le seuil est le quantile 96 % des rangs de validation, fixé avant toute consultation des étiquettes.
- Métriques mesurées pendant l'audit (`python -m jarvis.evaluate --seed 314159`, partition d'évaluation synthétique de 2 001 opérations dont 21 fraudes injectées) :
  - seuil 0,970706 ;
  - VP 13, FP 89, VN 1 891, FN 8 ;
  - précision 12,7 %, rappel 61,9 %, taux de faux positifs 4,49 % ;
  - identique à TESTING.md.

  Ces chiffres décrivent le générateur, pas une banque réelle.

**Corrélation et Predictive Shield** (`shield.py`), sans apprentissage.

- Une campagne s'ouvre quand trois comptes suspects ou plus visent un bénéficiaire rare (au plus 0,5 % de l'historique) en 40 minutes, et qu'un appareil rare relie au moins deux de ces comptes. Confiance : min(0,95 ; 0,70 + 0,04 × comptes).
- Exposition d'un compte : confiance × (1 − ∏(1 − poids_famille)).
  - Poids de famille = pertinence (bénéficiaire 0,65, appareil 0,85) × rareté × exp(−âge / 48 h).
  - Niveau modéré à partir de 0,23. Niveau élevé à partir de 0,58 avec deux familles.
- Graphe : NetworkX `MultiDiGraph` construit à la demande à une date donnée. Nœuds : compte, transaction, bénéficiaire, appareil, campagne.

**LLM.** Optionnel, via toute API compatible Chat Completions (`JARVIS_LLM_URL`, `JARVIS_LLM_MODEL`, `JARVIS_LLM_KEY` facultatif). Aucun modèle n'est configuré dans le dépôt. Son seul rôle est de choisir quels outils appeler et quelles protections proposer.

- Bornes :
  - 10 tours, 12 appels fournisseur, 5 actions par campagne ;
  - 1 024 jetons de sortie, contexte de 90 ko maximum, délai de 15 s ;
  - aucune redirection suivie ;
  - HTTPS obligatoire, ou HTTP en boucle locale seulement (Ollama possible mais pas nécessaire).
- Toute erreur fait basculer en secours (`degraded`).
- `python -m jarvis.llm_probe` vérifie un fournisseur sans déclencher d'action.

**Agent JARVIS** (`agent.py`). Un seul agent.

- Cinq outils :
  - `campaign`, `graph`, `exposures`, `profile` (lecture) ;
  - `protect` (proposition).
- Une proposition n'est examinée que si `campaign` et `exposures` ont été consultés et que le niveau demandé ne dépasse pas l'exposition calculée.
- Toute proposition passe par `Policies.request`, déterministe, qui exige des preuves datées antérieures et, pour le niveau élevé, deux familles de signaux corroborées.
- Le secours déterministe appelle les mêmes outils, dans l'ordre décroissant d'exposition, avec la même politique.
- Garde-fous :
  - l'agent n'a aucun pouvoir de suspension ;
  - une suspension critique exige l'éligibilité transactionnelle (score ≥ 0,995, campagne active depuis moins de 2 h, preuve indépendante d'un autre compte partageant appareil et bénéficiaire) et une approbation SOC, puis une nouvelle vérification de la politique ;
  - les restrictions durables sont toujours refusées.

**Comparaison A/B/C mesurée pendant l'audit** (`python -m jarvis.evaluate_agent`, mode secours, sans revue humaine, 1 000 comptes ; montants en centièmes de SIM).

A = réactif, B = bouclier avec autorisation critique directe, C = agent JARVIS de l'API.

| Graine | Bras | Comptes identifiés avant incident | Fraudes empêchées | Montant empêché | Friction légitime | Refus |
|---|---|---|---|---|---|---|
| 271828 | A | 0 | 3 | 174 243 | 0 | 1 |
| 271828 | B | 3 | 5 | 200 127 | 2 | 2 |
| 271828 | C | 3 | 2 | 25 884 | 2 | 4 |
| 161803 | A | 0 | 4 | 64 406 | 0 | 1 |
| 161803 | B | 3 | 6 | 120 890 | 2 | 2 |
| 161803 | C | 3 | 2 | 56 484 | 2 | 5 |
| 8675309 | A, B, C | 0, 2, 2 | 0 | 0 | 0 | 1, 2, 1 |

Taux de réussite des opérations légitimes : 100 % dans tous les bras.

Point d'honnêteté pour la présentation : sans approbation SOC, l'agent anticipe mieux mais empêche moins de fraudes que la défense réactive. La raison est qu'il n'a pas le droit de suspendre. La démonstration doit montrer l'approbation SOC.

## 8. Variables d'environnement

| Variable | Côté | Obligatoire | Rôle |
|---|---|---|---|
| `JARVIS_DB` | backend | non | Chemin SQLite (défaut `var/demo.sqlite3`) |
| `JARVIS_CORS_ORIGINS` | backend | non | Origines autorisées, boucle locale uniquement (défaut 5173 sur localhost et 127.0.0.1). Une origine invalide empêche le démarrage. |
| `JARVIS_SOC_TOKEN` | backend | pour la revue SOC | Secret d'au moins 24 caractères. Sans lui : 503 sur la décision et sur `human_review` |
| `JARVIS_LLM_URL`, `JARVIS_LLM_MODEL` | backend | pour `mode=llm` | Fournisseur Chat Completions. Sinon secours automatique |
| `JARVIS_LLM_KEY` | backend | non | Clé du fournisseur |
| `VITE_DATA_MODE` | frontend | non | `mock` (défaut) ou `api`. Surcharge possible dans Paramètres (`localStorage` `jarvis.dataMode`) |
| `VITE_API_BASE_URL` | frontend | non | Défaut `http://127.0.0.1:8000` |

Aucune valeur secrète ne figure dans le dépôt. Le secret SOC saisi dans l'interface reste en `sessionStorage`.

## 9. Installation et démarrage (PowerShell)

Backend, depuis `backend/` :

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -e '.[test]'
$env:JARVIS_CORS_ORIGINS = 'http://localhost:5173,http://127.0.0.1:5173'
$env:JARVIS_SOC_TOKEN = Read-Host -MaskInput 'Secret SOC (24 caractères min.)'   # facultatif
.\.venv\Scripts\python.exe -m uvicorn jarvis.api:app --host 127.0.0.1 --port 8000
```

Frontend, depuis `frontend/` :

```powershell
npm ci
$env:VITE_DATA_MODE = 'api'
npm run dev
```

Vérification : `http://127.0.0.1:8000/health` doit répondre `{"status":"ok","mode":"simulation"}` et l'interface ne doit pas afficher le badge « Données simulées ». Si Vite choisit un autre port que 5173, ajouter cette origine à `JARVIS_CORS_ORIGINS`, puis redémarrer le backend.

Tests :

- `.\.venv\Scripts\python.exe -m pytest` dans `backend/` ;
- `npm run typecheck` puis `npm run build` dans `frontend/` ;
- évaluations : `python -m jarvis.evaluate --seed 314159`, `python -m jarvis.evaluate_shield`, `python -m jarvis.evaluate_agent`.

Incohérence documentaire : `MANUAL_TESTS.md` et une partie de `backend/README.md` citent `.venv-phase2`, un environnement propre à l'ancien poste qui n'existe pas dans ce dépôt. Utiliser `.venv`.

## 10. Vérifications exécutées

Environnement d'audit : copie isolée du dépôt sous Linux (le poste Windows n'offrait pas de terminal à distance). Ton dossier `D:\jarvis-banking-shield` a été comparé fichier par fichier au commit de référence.

| Commande ou action | Résultat |
|---|---|
| Comparaison des 126 fichiers suivis du poste avec `f458188` (fins de ligne ignorées) | Identiques. Aucune modification non commitée. |
| `pip install -e '.[test]'` (venv neuf) | Succès |
| `python -m pytest -q -p no:cacheprovider` | 22 réussis, 1 avertissement (dépréciation `anyio.abc.BlockingPortal` dans Starlette), 8,2 s |
| `npm ci` | Succès |
| `npm run typecheck` (`tsc -b`) | Succès, aucune erreur |
| `npm run build` | Succès. Lots les plus lourds : `charts` 436 ko, `graph` 380 ko (non bloquant) |
| `python -m jarvis.evaluate --seed 314159` | Voir section 7, identique à TESTING.md |
| `python -m jarvis.evaluate_shield` et `python -m jarvis.evaluate_agent` | Succès, voir section 7 |
| Comparaison `openapi.json` et application | 24 routes, schémas identiques |
| `GET /health`, `GET /agent/tools` | `ok` ; 5 outils |
| CORS : origine `localhost:5173`, puis `localhost:5174` | En-tête accordé ; puis refusé (pas d'en-tête) |
| `POST /agent/runs` (secours) puis SSE complet | Terminé en environ 1 s ; 291 événements `agent` + `complete` ; second `POST` pendant le rejeu : 409 |
| Contenu du rejeu (graine 42) | 2 034 opérations, 111 observations, 1 campagne, 5 vérifications appliquées, 5 suspensions refusées (approbation SOC requise), 3 retraits, 2 expirations, 0 notification, 1 rapport |
| Revue SOC : `human_review=true` | 401 sans jeton et avec un mauvais jeton ; 200 avec jeton ; états `pending → approved → executed` ; seconde approbation identique : 200 sans exécution supplémentaire |
| Parcours navigateur (Chrome headless, build `VITE_DATA_MODE=api`) sur les 11 pages, détails, rechargement, revue SOC | Aucune erreur console, aucune requête échouée ; la projection se reconstruit après rechargement ; bouton Valider fonctionnel. Anomalies d'affichage listées en section 11. |

Vérifications impossibles :

- exécution sur le poste Windows lui-même ;
- fournisseur LLM réel (aucun configuré) ;
- Ollama et Qwen ;
- tests frontend automatisés (aucun n'existe) ;
- tests d'authentification autres que SOC (aucune authentification n'existe) ;
- parcours complet en mode `mock` (non exécuté).

## 11. Problèmes identifiés

Bloquants pour la démonstration :

1. Le rejeu JARVIS se termine en environ 1 s. Les sept étapes, les compteurs et le graphe passent de vide à final sans progression. Le bouton Arrêter n'a presque jamais le temps d'agir.
2. Le mode `mock` est le mode par défaut (`frontend/.env.example`, `config.ts`). Lancer `npm run dev` sans variable affiche des résultats simulés par le navigateur. C'est arrivé sur le poste d'intégration le 19 décembre au matin.
3. Sans `JARVIS_SOC_TOKEN` côté backend et sans secret saisi dans l'interface, la démonstration ne montre aucune suspension : 5 refus, 0 suspension.

Honnêteté des indicateurs (`projection.ts`, `httpService.ts`, pages) :

1. « Flux : Connecté » s'affiche avant tout rejeu : `openStream` simule `onOpen` pour le rejeu brouillon.
2. « Modèle IA disponible » s'affiche dans la Vue d'ensemble en mode secours, alors que le Centre de commandement affiche « Modèle IA indisponible ». Les deux calculs divergent.
3. « Montant frauduleux évité » additionne les opérations non exécutées, y compris des échecs de vérification légitimes. Aucune étiquette de fraude n'est disponible côté API.
4. Les « Résultats des interventions » sont toujours « Succès », même pour une authentification échouée.
5. Le mode d'agent est toujours affiché « Automatique » (valeur fixe).
6. Après la fin d'un rejeu, l'état « Actif » peut rester affiché jusqu'au prochain rafraîchissement (5 s).

Sécurité et fiabilité :

1. `POST /agent/runs` et `POST /agent/runs/{id}/stop` ne sont pas authentifiés.
2. `GET /agent/runs/{id}/approvals` et `/events` sont lisibles sans jeton (données synthétiques, accès boucle locale).
3. Les rôles de l'interface ne sont pas vérifiés par le serveur.
4. Aucun nettoyage de la base SQLite.
5. Aucun test frontend.
6. La page Performances est vide en mode `api`.
7. Documentation incohérente (`.venv-phase2`, `var/demo.sqlite3` par défaut alors que le poste utilise `var/dev.sqlite3`).

## 12. Différences avec l'ancien backend

Une référence historique est disponible : `elites.zip` (non suivi, à la racine du poste d'intégration). Il contient le dépôt backend d'origine `Grace1026-bip/JARVIS-Banking-Shield` (dépôt privé, non consultable pendant l'audit). Ce dépôt a un seul commit, `8c982585594b756b2692bc960c98998fe786cc5e` (18 décembre 2026, 18:41, « Initialisation du backend JARVIS Banking Shield »). Ses branches `main`, `develop`, `feature/backend` et `feature/frontend` pointent toutes sur ce commit.

Résultat de la comparaison : les 38 fichiers suivis du backend d'origine sont identiques, au contenu près (fins de ligne ignorées), au dossier `backend/` du commit `f458188`. L'intégration n'a modifié aucun fichier backend. Elle a ajouté le backend tel quel et adapté 19 fichiers frontend (couche `api/backend/`, `httpService.ts`, pages, types, libellés), plus le `README.md` et le `.gitignore` racine.

La version dont dispose Codex n'a pas pu être inspectée. Si Codex travaille sur le dépôt de Grace au commit `8c98258`, son backend est identique et il lui manque tout le frontend intégré. Cette hypothèse doit être vérifiée par Codex (voir CODEX_HANDOFF_PROMPT.md).
