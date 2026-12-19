# Prompt de passation pour Codex

Tu reprends le développement de JARVIS Banking Shield en parallèle de Claude Code. Lis ce prompt en entier avant toute action. Tu n'as pas accès aux conversations précédentes : tout ce dont tu as besoin est ici et dans `docs/handoff/`.

## 1. Contexte

JARVIS Banking Shield est un prototype de hackathon sur l'IA agentique et la cyber-résilience bancaire pour Rawbank. Il fonctionne uniquement sur des données synthétiques, et la monnaie est fictive (SIM, montants en centièmes). Objectif : livrer vite une application intégrée, stable, sécurisée, démontrable et honnête dans ses résultats.

Chaîne fonctionnelle :

1. détection d'anomalies (Isolation Forest) ;
2. corrélation de campagnes ;
3. Predictive Shield : exposition des comptes liés par bénéficiaire ou appareil rares, puis graphe NetworkX ;
4. agent JARVIS unique : outils, LLM optionnel, secours déterministe ;
5. politique déterministe qui décide ;
6. approbation SOC humaine pour toute suspension.

## 2. Version de référence

- Dépôt : `https://github.com/JOSEPH19-cyber/jarvis-banking-shield.git`.
- Branche : `feat/integration-backend`.
- Commit : `f45818828ac529a58628497ea75358c05b2dae1a`, arbre `e4050942e291f1deeeae2ee85c8ee3fc178c83f9`, 126 fichiers suivis.
- Si l'équipe les a créées : étiquette `handoff-base-2026-12-19`, branche commune `integration`, ta branche `codex/lot-a`.

Ton ancienne version est probablement le dépôt backend `Grace1026-bip/JARVIS-Banking-Shield`, commit `8c98258`, avec les fichiers à la racine. Son contenu backend est identique au dossier `backend/` de la référence. La référence y ajoute le frontend React intégré. Tout ce que ton ancienne version n'a pas existe déjà : ne le refais pas.

## 3. Première étape obligatoire (tâche A1) : vérifier avant de modifier

1. Cloner la référence dans un nouveau dossier. Ne rien copier depuis l'ancien dossier. Sauvegarder l'ancien dépôt selon `docs/handoff/GIT_WORKFLOW.md` section 3.
2. Vérifier :
   - `git rev-parse HEAD` (ou le commit de `integration`) ;
   - `git status` ;
   - `git rev-parse HEAD^{tree}` sur la référence.
3. Lire `docs/handoff/PROJECT_STATE.md`, `API_INTEGRATION.md`, `PARALLEL_WORK_PLAN.md`, `GIT_WORKFLOW.md` et `HANDOFF_MANIFEST.md`.
4. Exécuter et noter les résultats réels :
   - `cd backend && python -m venv .venv && .\.venv\Scripts\python.exe -m pip install -e '.[test]' && .\.venv\Scripts\python.exe -m pytest` (attendu : 22 réussis) ;
   - `cd frontend && npm ci && npm run typecheck && npm run build` (attendu : succès) ;
   - `.\.venv\Scripts\python.exe -m jarvis.evaluate --seed 314159` (attendu : seuil 0,970706, VP 13, FP 89, VN 1 891, FN 8).
5. Écrire `docs/handoff/CODEX_VERIFICATION.md` : SHA, état Git, commandes, résultats, avertissements, et toute divergence avec les documents.
6. S'arrêter et signaler les divergences à l'équipe avant de modifier du code. Sans divergence, poursuivre après validation humaine.

## 4. Architecture actuelle (résumé)

- `backend/jarvis/` (FastAPI, SQLite) :
  - `api.py` : assemblage, CORS boucle locale, cycle de vie ;
  - `agent.py`, `agent_api.py` : agent, rejeux `/agent/runs`, SSE ;
  - `approvals.py` : SOC, Bearer `JARVIS_SOC_TOKEN`, 60 s, revérification de la politique ;
  - `shield.py`, `shield_api.py` : exposition, `Policies`, graphe ;
  - `detection.py`, `correlation.py`, `analysis*.py` : détection phase 2 ;
  - `datasets.py`, `shield_scenario.py` : générateurs synthétiques étiquetés, étiquettes réservées aux évaluateurs ;
  - `store.py` : schéma SQLite créé au démarrage, sans migration ;
  - `evaluate*.py`, `llm_probe.py` : outils hors API.
- `frontend/` (React 18, Vite 5, TypeScript 5.6, Tailwind, Cytoscape, Recharts, TanStack Query). En mode `api`, il n'appelle que `/health`, `/agent/tools`, `/agent/runs*` et le SSE `/agent/runs/{id}/stream`. `src/api/backend/projection.ts` reconstruit toutes les vues à partir du journal. Le mode `mock` (`src/mocks/engine.ts`) simule tout dans le navigateur.

## 5. Modifications déjà réalisées par l'intégration (ne pas refaire)

- Backend importé tel quel sous `backend/`, avec 38 fichiers, sans modification de code.
- Couche `frontend/src/api/backend/` (`types.ts`, `projection.ts`) et `httpService.ts` branchés sur `/agent/runs` et le SSE.
- Pages adaptées au mode `api` :
  - Centre de démonstration (mode `fallback` ou `llm`, 30 à 3 000 comptes, graine) ;
  - Paramètres (mode de données, secret SOC de session) ;
  - Transactions (montants en SIM) ;
  - Performances (état vide honnête).
- Identité visuelle Rawbank (noir et jaune, modes clair et sombre).

## 6. Ce qui fonctionne (vérifié le 19/12/2026)

- 22 tests backend ; typecheck et build frontend.
- Rejeu de secours complet par l'API et le SSE : 291 événements puis `complete`, 409 si un rejeu est déjà actif.
- Approbation SOC : 401 sans jeton, `pending → approved → executed`, pas de double exécution.
- Console en mode `api` sur les 11 pages, sans erreur console ; reconstruction après rechargement.
- `openapi.json` conforme à l'application (24 routes).

## 7. Problèmes encore présents

- Rejeu terminé en environ 1 s, sans progression visible.
- Mode `mock` par défaut.
- Aucune suspension sans approbation SOC.
- Indicateurs trompeurs dans la console : flux « Connecté » sans rejeu, disponibilité du modèle contradictoire, « Montant frauduleux évité » sans étiquettes, résultats toujours « Succès ».
- `POST /agent/runs` et `/stop` non authentifiés ; rôles uniquement côté navigateur.
- Mode `llm` jamais vérifié de bout en bout.
- Aucune métrique A/B/C exposée par l'API.
- Aucun test frontend.
- Documentation qui cite `.venv-phase2`.
- Base SQLite sans nettoyage.

## 8. Tes tâches (lot A, exclusivement)

| ID | Prio | Objet |
|---|---|---|
| A1 | P0 | Vérification de la version et rapport `CODEX_VERIFICATION.md` (section 3) |
| A2 | P0 | Démarrage fiable : `scripts/start-demo.ps1`, `scripts/check-demo.ps1`, `frontend/.env.example` avec `VITE_DATA_MODE=api`, `README.md` racine, `docs/DEMO_RUNBOOK.md` avec le scénario jury incluant l'approbation SOC |
| A3 | P1 | Authentification opérateur opt-in (`JARVIS_REQUIRE_OPERATOR_AUTH=1`) sur `POST /agent/runs` et `POST /agent/runs/{id}/stop`. Désactivée par défaut, comportement inchangé |
| A4 | P1 | Faux fournisseur Chat Completions local pour tester `mode=llm` et la bascule en secours, sans téléchargement |
| A5 | P1 | Routes additives `POST /evaluations` et `GET /evaluations/latest` (A/B/C sur les graines réservées, `data_origin: "synthetic"`) |
| A6 | P1 | Test de contrat SSE et fixture `backend/tests/fixtures/agent_run_seed42.jsonl` |
| A7 | P2 | Mise en cohérence de la documentation backend |
| A8 | P2 | Outil `python -m jarvis.maintenance --keep N` avec sauvegarde préalable |

Critères d'acceptation, fichiers et tests détaillés : `docs/handoff/PARALLEL_WORK_PLAN.md` section 3.

## 9. Tâches réservées à Claude Code (lot B) : ne pas y toucher

Pour mémoire :

- B1 : rythme de lecture du journal dans l'interface ;
- B2 : indicateurs honnêtes ;
- B3 : mode `api` par défaut dans le code ;
- B4 : tests Vitest ;
- B5 : parcours SOC ;
- B6 : page Performances (après ton A5) ;
- B7 : envoi du jeton opérateur (après ton A3) ;
- B8 : chargement différé ;
- B9 : filtre de graphe ;
- B10 : documents de passation.

## 10. Fichiers

Tu peux modifier :

- `backend/jarvis/**`, `backend/tests/**`, `backend/pyproject.toml`, `backend/*.md`, `backend/API_CONTRACT.md`, `backend/openapi.json`, `backend/.env.example` ;
- `scripts/**`, `README.md` racine, `.gitignore` racine, `frontend/.env.example` ;
- `docs/DEMO_RUNBOOK.md`, `docs/handoff/CODEX_VERIFICATION.md`.

Ne modifie pas sans coordination :

- tout `frontend/src/**` ;
- `frontend/package.json`, `package-lock.json`, `vite.config.ts`, `tsconfig.json`, `tailwind.config.js` ;
- `frontend/src/mocks/engine.ts` (gelé pour les deux) ;
- `docs/handoff/*.md` hors `CODEX_VERIFICATION.md` (signale les corrections dans ta demande de fusion).

## 11. Contrats API à respecter

- Ne supprime ni ne renomme aucune route ni aucun champ existant. Les routes suivantes et le format `AuditEvent {sequence, kind, mode, payload}` sont utilisés par le frontend et doivent rester stables :
  - `/health`, `/agent/tools` ;
  - `/agent/runs`, `/agent/runs/{id}`, `/agent/runs/{id}/stop`, `/agent/runs/{id}/stream` ;
  - `/agent/runs/{id}/approvals/{approval_id}/{approve|refuse}`.
- Le SSE émet `event: agent`, avec `id:` égal à la séquence, puis `event: complete`. Les clés de chaque `kind` sont listées dans `docs/handoff/API_INTEGRATION.md` section 3.
- Toute addition est commitée avec `API_CONTRACT.md`, `openapi.json` (régénéré depuis `create_app(...).openapi()`) et une note de mise à jour pour `API_INTEGRATION.md`.

## 12. Contraintes de sécurité

- Un seul agent JARVIS.
- Ne pas affaiblir :
  - `Policies.request` ;
  - `critical_eligible` ;
  - l'interdiction de suspension automatique dans la voie agentique ;
  - `require_soc` (comparaison en temps constant, 24 caractères minimum) ;
  - le délai de 60 s ;
  - la revérification après approbation ;
  - la validation CORS (boucle locale uniquement) ;
  - les bornes du fournisseur LLM (HTTPS ou boucle locale, sans redirection, budgets d'appels et de contexte).
- Aucun secret dans le dépôt, les journaux, les événements SSE ou les documents. Les étiquettes de vérité restent dans les évaluateurs : jamais dans SQLite ni dans l'API, hormis des agrégats.
- Aucune dépendance payante. Le développement doit fonctionner sans Ollama, sans Qwen et sans téléchargement volumineux.
- Ne présente jamais un résultat simulé comme mesuré sur des données Rawbank.
- Ne supprime aucune donnée locale sans autorisation explicite.
- Commentaires en français, compréhensibles, sans emojis. Corrections ciblées plutôt que refontes.

## 13. Commandes

```powershell
# Backend
cd backend
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -e '.[test]'
$env:JARVIS_CORS_ORIGINS = 'http://localhost:5173,http://127.0.0.1:5173'
$env:JARVIS_SOC_TOKEN = Read-Host -MaskInput 'Secret SOC (24 caractères min.)'
.\.venv\Scripts\python.exe -m uvicorn jarvis.api:app --host 127.0.0.1 --port 8000   # un seul worker
.\.venv\Scripts\python.exe -m pytest
.\.venv\Scripts\python.exe -m jarvis.evaluate_agent

# Frontend
cd frontend
npm ci
$env:VITE_DATA_MODE = 'api'
npm run dev
npm run typecheck
npm run build
```

## 14. Procédure Git

- Travaille uniquement sur `codex/lot-a`, ou sur des branches courtes issues de cette branche.
- Commits petits, en français, préfixés par l'identifiant de tâche.
- Synchronise par `git fetch origin` puis `git merge --no-ff origin/integration`.
- Fusion vers `integration` uniquement par demande de fusion relue par l'autre développeur, après les tests de `GIT_WORKFLOW.md` section 8.
- A3 et A5 doivent être fusionnés avant que Claude Code commence B7 et B6. Annonce le SHA fusionné.
- Interdits :
  - push forcé ;
  - `reset --hard` ou rebase de branche partagée ;
  - fusion automatique non relue ;
  - copie d'un dossier sur un autre ;
  - commit de `.venv`, `node_modules`, `dist`, bases SQLite, ZIP ou `.env`.
- En cas de conflit sur un fichier du lot B : arrêter et contacter l'équipe.

## 15. Ce que tu dois rendre à chaque fusion

- La liste des tâches traitées et des fichiers modifiés.
- Les commandes exécutées, avec leurs résultats réels (nombre de tests, échecs, avertissements). N'invente aucun résultat ; signale ce qui n'a pas pu être vérifié.
- Les contrats ajoutés, s'il y en a, et leur documentation.
- Les limites restantes.
