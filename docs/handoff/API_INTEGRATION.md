# Contrat d'intégration frontend–backend

Référence : commit `f45818828ac529a58628497ea75358c05b2dae1a`. Le contrat formel du backend reste `backend/API_CONTRACT.md` et `backend/openapi.json`. Pendant l'audit, `openapi.json` a été trouvé conforme à l'application : 24 routes et des schémas identiques. Ce document décrit ce que le frontend utilise réellement et les écarts constatés.

## 1. Principes

- Le frontend choisit sa source au chargement (`src/api/config.ts`), dans cet ordre de priorité : `localStorage.jarvis.dataMode`, puis `VITE_DATA_MODE`, puis `mock`. En mode `mock`, aucun appel réseau n'est fait : `src/mocks/engine.ts` simule tout dans le navigateur.
- En mode `api`, le « scénario » de l'interface est un rejeu JARVIS (`/agent/runs`). Toutes les vues sont reconstruites dans le navigateur par `RunProjection` (`src/api/backend/projection.ts`), à partir du journal SSE. Aucune vue ne lit directement `/shield/runs`, `/analyses` ou `/scenarios`.
- Les composants ne dépendent que de l'interface `JarvisService` (`src/api/service.ts`). Toute évolution du backend se traite dans `httpService.ts` et `projection.ts`, pas dans les pages.
- Montants : `amount_minor` en centièmes de SIM, une unité fictive. L'indice d'exposition va de 0 à 1 côté backend et s'affiche sur 100.

## 2. Routes utilisées par le frontend

| Action d'interface | Appel | Corps / paramètres | Réponse | Erreurs gérées |
|---|---|---|---|---|
| Disponibilité (Paramètres, en-tête) | `GET /health` | aucun | `{"status":"ok","mode":"simulation"}` | réseau : « Backend injoignable » |
| Catalogue d'outils | `GET /agent/tools` | aucun | liste `{name, description, input_schema, output, output_schema, permission}` | aucune |
| Démarrer / Nouveau rejeu | `POST /agent/runs` | `{seed, accounts (30–3000), mode: "fallback"\|"llm", human_review?: true}` (`human_review` envoyé seulement si un secret SOC est saisi) | 202 `RunState {id, status, mode, stopped}` | 409 rejeu déjà actif ; 503 si `human_review` sans `JARVIS_SOC_TOKEN` ; 422 entrée invalide |
| État | `GET /agent/runs/{id}` (toutes les 5 s) | aucun | `RunState` | 404 : identifiant local oublié |
| Arrêter | `POST /agent/runs/{id}/stop` | aucun | `RunState` | 404 |
| Journal temps réel | `GET /agent/runs/{id}/stream?after=<séquence>` (EventSource) | en-tête `Last-Event-ID` accepté | `event: agent` (un `AuditEvent` JSON par message, `id:` = séquence), puis `event: complete` `{"status": ...}` | 422 curseur invalide ; reconnexion avec `after` par `streamManager.ts` (6 essais, attente exponentielle plafonnée à 10 s) |
| Valider / Refuser | `POST /agent/runs/{id}/approvals/{approval_id}/approve\|refuse` | en-tête `Authorization: Bearer <secret SOC>` | `Approval` | 401 secret refusé ; 409 expirée ou déjà arbitrée ; 503 secret non configuré côté backend |

Le frontend n'utilise pas les routes suivantes, qui sont disponibles et testées :

- `GET /agent/runs/{id}/events` ;
- `GET /agent/runs/{id}/approvals` ;
- `/shield/runs*` ;
- `/analyses*` ;
- `/scenarios*`.

Données conservées par le navigateur :

- identifiant du rejeu courant : `localStorage.jarvis.api.runId` ;
- configuration (`seed`, `accounts`, `mode`) : `localStorage.jarvis.api.runConfig` ;
- secret SOC : `sessionStorage.jarvis.api.socToken`.

## 3. Journal SSE `AuditEvent`

`{sequence: int, kind: str, mode: "fallback"|"llm", payload: object}`. Les champs listés ci-dessous ont été observés dans un rejeu réel pendant l'audit.

| `kind` | Clés du `payload` | Projection frontend |
|---|---|---|
| `transactions` | `items: Outcome[]` (lots de 40, ou vidés à chaque suspect) | Liste des transactions, horloge simulée |
| `observation` | `Detection` sans `incident_status` : `event_id, account_id, occurred_at, amount_minor, beneficiary_id, channel, score, threshold, suspect, factors, profile, model_version, explanation` | Anomalies, détail transaction, étape 2 |
| `alert` | `recipient, campaign {campaign_id, confirmed_at, confidence_index, evidence_ids}` | Campagne, alerte SOC, étape 3 |
| `risk_snapshot` | `graph` (`Graph` ou `null`), `exposures: Exposure[]`, `at` | Graphe, expositions, étape 4 |
| `tool` | `name, result` | Outils utilisés, journal |
| `plan` | `campaign_id, stage ("proposed"\|"completed"), proposals[], accounts_protected?` | Journal, statut de campagne |
| `decision` | `Decision` (voir `openapi.json`) | Protections, décisions, étapes 5 et 7 |
| `approval` | `Approval` (états successifs `pending`, `approved`/`refused`/`expired`, `executed`/`execution_failed`) | Décision « À valider » |
| `outcome` | `Outcome` (action différente de `normal` ou vérification demandée) | Résultats d'interventions, vérifications |
| `review` | `decision_id?, account_id?, evidence_id?, result?, reason` | Journal |
| `notification` | `account_id, event_id, previous_event_id, reason, message` | Notifications clients, étape 6 |
| `report` | `campaign_id, facts {chronology, accounts, plan, decisions, approvals, outcomes}, hypotheses, risks, recommendations` | Rapports |
| `indicators` | `transactions, campaigns, completed, denied, exposed_accounts` | Bilan du journal |
| `degraded` | `reason` | État « Mode dégradé » |
| `error` | `reason` | État « Hors ligne » |

Le correspondance des types de relation du graphe se fait dans `projection.ts` :

- `initiated` → `initiated` ;
- `targets` → `paid_to` ;
- `uses` → `shares_signal` ;
- `correlates` → `part_of`.

Le nœud backend `device` devient un nœud `signal` dans l'interface. Le type d'interface `exposed_via` n'a aucun équivalent backend : sa case à cocher n'a donc aucun effet en mode `api`.

## 4. Authentification et sessions

- Aucune session et aucun compte utilisateur.
- Seule la décision SOC est protégée : Bearer comparé en temps constant à `JARVIS_SOC_TOKEN`, d'au moins 24 caractères.
- Le rôle choisi dans l'en-tête (`localStorage.jarvis.role`) ne fait que griser des boutons. Le serveur ne le connaît pas.
- Le secret SOC est saisi dans Paramètres → Contrôle SOC avec le rôle Administrateur, mais seul le rôle Responsable de sécurité peut cliquer sur Valider (matrice `roles.tsx`). Il faut donc changer de rôle entre les deux.

## 5. CORS

`JARVIS_CORS_ORIGINS` n'accepte que des origines de boucle locale explicites. Méthodes `GET` et `POST`. En-têtes `Content-Type`, `Last-Event-ID` et `Authorization`. Pas d'identifiants.

Vérifié pendant l'audit : `http://localhost:5173` est accepté et `http://localhost:5174` refusé. Si Vite change de port, le navigateur bloque les appels et l'interface affiche « Backend injoignable ».

## 6. Écarts et incompatibilités constatés

| Réf. | Constat | Cause | Fichier |
|---|---|---|---|
| I1 | Rejeu complet en environ 1 s : l'interface passe directement de vide à final | Le moteur ne respecte aucun rythme ; seule l'approbation SOC attend 60 s en temps réel | `agent.py`, `httpService.ts` (`openStream`) |
| I2 | « Flux : Connecté » avant tout rejeu | `openStream` appelle `onOpen` pour `DRAFT_RUN_ID` | `httpService.ts` |
| I3 | Disponibilité du modèle contradictoire selon la page | `getSystemStatus` : `available = reachable && !degraded` ; `getAgentState` : `mode === 'llm' && !degraded` | `httpService.ts`, `projection.ts` |
| I4 | « Montant frauduleux évité » non fondé | Somme des opérations au résultat différent de `completed`, sans étiquette | `projection.ts` (`getDashboard`, `listReports`) |
| I5 | Résultats d'intervention toujours « Succès » | `result: 'success'` codé en dur | `projection.ts` (`toActionOutcome`) |
| I6 | Mode « Automatique » toujours affiché | `mode: 'auto'` codé en dur | `httpService.ts`, `projection.ts` |
| I7 | Gravité d'alerte et statut de campagne déduits par le frontend | Le backend ne fournit ni gravité ni cycle de vie de campagne | `projection.ts` |
| I8 | Page Performances vide en mode `api` | Aucune route d'évaluation | `httpService.ts` (`getMetrics`) |
| I9 | Notifications sans canal | Le backend n'envoie pas de canal | `projection.ts` |
| I10 | Accusé de réception des alertes perdu au rechargement | Stocké en mémoire de la projection | `projection.ts` |
| I11 | Pause, vitesse et mode manuel indisponibles en mode `api` | Non proposés par le backend ; l'interface affiche une erreur explicite | `httpService.ts` |
| I12 | Seuil critique 0,995 dupliqué | Constante codée en dur des deux côtés | `shield.py`, `projection.ts` |

Données codées en dur côté frontend en mode `api` :

- `BACKEND_POLICIES`, le tableau des politiques affiché dans Paramètres, recopié depuis la documentation et non lu depuis l'API ;
- les libellés et la gravité des alertes ;
- le seuil critique.

Composants entièrement simulés en mode `mock` : toutes les pages, y compris les métriques de la page Performances. Le badge « Données simulées » les signale.

## 7. Règles de modification du contrat

- Toute route ou tout champ nouveau doit être additif. Aucune suppression ni aucun renommage sans accord des deux développeurs.
- Le responsable de la modification met à jour, dans le même commit :
  - `backend/API_CONTRACT.md` ;
  - `backend/openapi.json`, régénéré avec `create_app(...).openapi()` ;
  - ce document.
- `frontend/src/api/backend/types.ts` reste le reflet exact du fil. Seul le propriétaire du lot frontend le modifie, après fusion du changement backend.
