# Plan de travail parallèle Codex / Claude Code

Base commune : commit `f45818828ac529a58628497ea75358c05b2dae1a`. Tous les problèmes cités sont décrits dans PROJECT_STATE.md (sections 6 et 11) et dans API_INTEGRATION.md (section 6).

## 1. Principe de découpage

Le découpage ne suit pas simplement la frontière frontend/backend. Il suit la propriété des fichiers et des contrats.

- **Lot A — Codex.** Backend, outillage de démarrage, vérifications automatisées côté serveur, contrats API, documentation d'exploitation. Codex part d'une ancienne version : ces tâches demandent peu de connaissance de la couche d'intégration frontend.
- **Lot B — Claude Code.** Couche d'intégration frontend (`src/api/**`, pages, état de simulation). Claude Code l'a écrite et la connaît.

Un fichier n'a qu'un propriétaire. Quand une tâche d'un lot dépend d'un changement de l'autre lot, l'ordre d'intervention est fixé ci-dessous.

## 2. Propriété des fichiers

| Fichiers | Propriétaire | Règle pour l'autre lot |
|---|---|---|
| `backend/jarvis/**`, `backend/tests/**`, `backend/pyproject.toml` | A | Lecture seule |
| `backend/API_CONTRACT.md`, `backend/openapi.json`, `backend/*.md` | A | Lecture seule ; demander les évolutions de contrat à A |
| `scripts/**` (nouveau), `README.md` racine, `.gitignore` racine, `frontend/.env.example` | A | Lecture seule |
| `docs/DEMO_RUNBOOK.md` (nouveau), `docs/handoff/CODEX_VERIFICATION.md` (nouveau) | A | Relecture et commentaires uniquement |
| `frontend/src/**` (hors `src/mocks/engine.ts`), `frontend/package.json`, `frontend/package-lock.json`, `frontend/vite.config.ts`, `frontend/tsconfig.json`, `frontend/tailwind.config.js` | B | Lecture seule |
| `frontend/src/api/backend/types.ts` | B | Mis à jour par B après fusion d'un changement de contrat de A |
| `docs/handoff/*.md` (hors `CODEX_VERIFICATION.md`) | B | A signale les corrections dans sa demande de fusion ; B les applique |
| `frontend/src/mocks/engine.ts` | personne (gelé) | Aucune modification sans accord des deux |
| Identité visuelle (`index.css`, `tailwind.config.js`, `ThemeProvider.tsx`) | B | Ne pas modifier |

## 3. Lot A — Codex

| ID | Prio | Problème | Fichiers autorisés | Dépendances | Critères d'acceptation | Tests à exécuter |
|---|---|---|---|---|---|---|
| A1 | P0 | Vérifier que la version reçue correspond à la passation avant tout changement | `docs/handoff/CODEX_VERIFICATION.md` (nouveau) | aucune | Le rapport donne : SHA vérifié, résultat de `git status`, 22 tests passés ou écarts, typecheck et build, divergences avec les documents. Aucun code modifié. | `pytest`, `npm ci`, `npm run typecheck`, `npm run build` |
| A2 | P0 | Démarrage de démonstration non fiable : mode `mock` par défaut, port CORS, secret SOC oublié | `scripts/start-demo.ps1`, `scripts/check-demo.ps1` (nouveaux), `frontend/.env.example` (`VITE_DATA_MODE=api`), `README.md` racine, `docs/DEMO_RUNBOOK.md` (nouveau) | aucune (B3 traite la valeur par défaut dans le code) | Un clone propre démarre backend et frontend en mode `api` avec une commande documentée. Le script de contrôle vérifie `/health`, l'en-tête CORS pour l'origine réelle de Vite et la présence de `JARVIS_SOC_TOKEN` (sans l'afficher). Il échoue clairement sinon. Le runbook décrit le scénario jury avec l'approbation SOC. Aucun secret n'est écrit sur disque. | Exécution des scripts sur Windows PowerShell ; `curl -H "Origin: http://localhost:5173" -i http://127.0.0.1:8000/health` |
| A3 | P1 | `POST /agent/runs` et `POST /agent/runs/{id}/stop` non authentifiés | `backend/jarvis/agent_api.py`, `backend/jarvis/security.py` (nouveau, facultatif), `backend/tests/test_access_control.py` (nouveau), `API_CONTRACT.md`, `openapi.json`, `.env.example` | aucune ; B7 attend sa fusion | Opt-in par `JARVIS_REQUIRE_OPERATOR_AUTH=1` : Bearer exigé (secret distinct ou `JARVIS_SOC_TOKEN`, comparaison en temps constant). 401 sans jeton. Désactivé : comportement actuel inchangé et 22 tests existants verts. Aucun secret dans les journaux. | `pytest` complet + nouveaux tests 401/202/200 |
| A4 | P1 | Mode `llm` jamais vérifié de bout en bout | `backend/tests/fake_llm.py` (nouveau), `backend/tests/test_llm_mode.py` (nouveau), section « LLM local facultatif » de `backend/README.md` | aucune | Un faux fournisseur Chat Completions local (bibliothèque standard, port éphémère) fait exécuter un rejeu `mode=llm`. Les événements `tool` portent `mode: "llm"`. Une réponse invalide ou un délai dépassé produit `degraded` puis le secours. Aucun téléchargement ni service payant. Ollama/Qwen documentés comme facultatifs. | `pytest tests/test_llm_mode.py` puis `pytest` complet |
| A5 | P1 | Aucune métrique A/B/C exposée par l'API | `backend/jarvis/evaluation_api.py` (nouveau), `backend/jarvis/api.py` (enregistrement du routeur), `backend/jarvis/store.py` (table `evaluations` additive), `backend/tests/test_evaluation_api.py` (nouveau), `API_CONTRACT.md`, `openapi.json` | aucune ; B6 attend sa fusion | Routes additives : `POST /evaluations` (lance en tâche de fond et renvoie l'état) et `GET /evaluations/latest`. Résultats issus de `evaluate_agent.compare` sur les graines réservées. Champ `data_origin: "synthetic"`. Étiquettes jamais exposées individuellement. Aucune route existante modifiée. | `pytest` complet ; comparaison des valeurs avec `python -m jarvis.evaluate_agent` |
| A6 | P1 | Contrat SSE non verrouillé par un test | `backend/tests/test_sse_contract.py` (nouveau), `backend/tests/fixtures/agent_run_seed42.jsonl` (nouveau) | aucune | Le test exécute un rejeu de secours graine 42 et vérifie, pour chaque `kind`, les clés listées dans API_INTEGRATION.md section 3. Il enregistre le journal en fixture versionnée, que B peut réutiliser. | `pytest tests/test_sse_contract.py` |
| A7 | P2 | Documentation incohérente (`.venv-phase2`, base par défaut `var/demo.sqlite3` contre `var/dev.sqlite3`) | `backend/README.md`, `backend/MANUAL_TESTS.md`, `backend/TESTING.md` | aucune | Commandes valides sur un clone propre avec `.venv`. Historique des mesures conservé. | relecture + exécution des commandes |
| A8 | P2 | Base SQLite sans nettoyage | `backend/jarvis/maintenance.py` (nouveau), `backend/tests/test_maintenance.py` (nouveau) | aucune | `python -m jarvis.maintenance --keep N` conserve les N derniers rejeux et leurs approbations. Refus si un rejeu est `running`. Sauvegarde préalable du fichier. Rien n'est supprimé sans l'option explicite. | `pytest` complet |

## 4. Lot B — Claude Code

| ID | Prio | Problème | Fichiers autorisés | Dépendances | Critères d'acceptation | Tests à exécuter |
|---|---|---|---|---|---|---|
| B1 | P0 | Rejeu instantané : aucune progression visible (I1) | `frontend/src/api/httpService.ts`, `frontend/src/api/streamManager.ts`, `frontend/src/features/simulation/SimulationProvider.tsx`, `frontend/src/components/jarvis/SimulationControls.tsx`, `frontend/src/pages/DemoCenterPage.tsx` | aucune | Le journal SSE est rejoué dans l'interface à un rythme réglable (×1 à ×8), avec pause de l'affichage. L'interface indique honnêtement qu'il s'agit de la lecture du journal, et non du moteur. L'approbation SOC en attente interrompt la lecture et reste traitable dans les 60 s réelles. Rechargement et reprise par `after` intacts. | `npm run typecheck`, `npm run build`, parcours navigateur, tests B4 |
| B2 | P1 | Indicateurs trompeurs (I2 à I7, I9, I10) | `frontend/src/api/backend/projection.ts`, `frontend/src/api/httpService.ts`, `frontend/src/pages/OverviewPage.tsx`, `CommandCenterPage.tsx`, `AlertsPage.tsx`, `ShieldPage.tsx`, `frontend/src/utils/labels.ts` | aucune | « Connecté » seulement avec un flux réel ouvert. Disponibilité du modèle identique sur toutes les pages (secours : « Aucun LLM, secours déterministe »). « Montant des opérations bloquées » au lieu de « frauduleux évité » en mode `api`. Résultat d'intervention dérivé de `result` et `verification`. Mode d'agent affiché d'après le rejeu. Aucune valeur inventée. | `npm run typecheck`, tests B4, parcours navigateur |
| B3 | P0 | Mode `mock` par défaut dans le code | `frontend/src/api/config.ts`, `frontend/src/layouts/ConnectionBanner.tsx` | coordination avec A2 (même valeur `api`) | Sans variable, l'application démarre en mode `api`. Si le backend est injoignable, le bandeau propose le mode Mock explicitement. Le mode Mock reste accessible et signalé. | `npm run build`, test manuel sans backend |
| B4 | P1 | Aucun test frontend | `frontend/package.json`, `package-lock.json`, `frontend/vitest.config.ts` (nouveau), `frontend/src/**/__tests__/**` (nouveaux) | fixture A6 facultative | Vitest installé (gratuit). Tests de `RunProjection` sur un journal réel : compteurs, protections, approbations, statut. Tests de `StreamManager` : doublons et reprise. `npm test` vert. | `npm test`, `npm run typecheck` |
| B5 | P1 | Parcours SOC malcommode : l'administrateur saisit le secret, mais seul le responsable valide | `frontend/src/features/simulation/roles.tsx`, `frontend/src/pages/SettingsPage.tsx`, `frontend/src/features/agent/DecisionCard.tsx`, `frontend/src/pages/CommandCenterPage.tsx` | aucune | Le responsable de sécurité peut saisir le secret SOC de session. Compte à rebours de 60 s visible sur la demande. Messages 401, 409 et 503 explicites. La matrice reste documentée comme démonstration sans contrôle serveur. | typecheck, parcours navigateur avec secret |
| B6 | P1 | Page Performances vide en mode `api` | `frontend/src/api/httpService.ts`, `frontend/src/api/backend/types.ts`, `frontend/src/pages/PerformancePage.tsx` | après fusion de A5 | Affiche A, B et C depuis `/evaluations/latest`, avec mention « données synthétiques » et la graine. État vide honnête tant que rien n'est calculé. | typecheck, tests B4, parcours navigateur |
| B7 | P1 | Jeton opérateur à transmettre | `frontend/src/api/httpService.ts`, `frontend/src/pages/SettingsPage.tsx` | après fusion de A3 | Avec l'option backend active, Démarrer et Arrêter envoient le Bearer de session. Sans l'option, aucun changement. | typecheck, parcours navigateur dans les deux configurations |
| B8 | P2 | Lots JavaScript lourds (`charts` 436 ko, `graph` 380 ko) | `frontend/src/routes/index.tsx` | aucune | Chargement différé des pages Shield, Performances et Vue d'ensemble graphe. Build sans régression. | `npm run build` |
| B9 | P2 | Filtre « Exposition via » sans effet en mode `api` | `frontend/src/pages/ShieldPage.tsx`, `frontend/src/features/shield/useGraphFilters.ts` | aucune | Le filtre est masqué quand le type de relation est absent des données. | typecheck |
| B10 | P2 | Documents de passation à maintenir | `docs/handoff/*.md` (hors `CODEX_VERIFICATION.md`) | après A1 | Les divergences signalées par Codex sont intégrées. | relecture |

## 5. Ordre d'intervention et points de synchronisation

1. A1 et lecture des documents par Codex. Aucune fusion avant la validation humaine de A1.
2. En parallèle : A2, A4, A6 (Codex) et B1, B2, B3 (Claude Code). Aucun fichier commun.
3. Fusion de A3, puis B7. Fusion de A5, puis B6. Ces paires suivent toujours cet ordre.
4. B4 peut s'appuyer sur la fixture de A6 dès sa fusion. Sinon, B4 enregistre son propre journal sous `frontend/src/api/backend/__tests__/`.

Points de synchronisation : à chaque fusion dans `integration`, avec un message court donnant SHA, tâches, tests exécutés et contrats touchés.

## 6. Règles communes

- Un seul agent JARVIS. Ne pas affaiblir `Policies.request`, `require_soc`, le délai SOC, la validation CORS ni les bornes du fournisseur LLM.
- Pas de résultats fictifs en mode `api`. Une donnée absente du backend s'affiche comme indisponible.
- Commentaires en français, sans emojis. Aucune dépendance payante. Aucun secret dans le dépôt ni dans les journaux.
- Toute modification de contrat est additive et documentée dans le même commit (voir API_INTEGRATION.md section 7).
