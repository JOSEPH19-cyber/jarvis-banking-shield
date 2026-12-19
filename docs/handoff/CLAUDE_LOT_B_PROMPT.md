# Prompt de reprise pour Claude Code — Lot B

Tu reprends le développement de JARVIS Banking Shield en parallèle de Codex. Lis ce prompt en entier avant toute action. Il suffit à lui seul : il ne suppose aucun accès aux conversations précédentes. Les détails sont dans `docs/handoff/`.

## 1. Contexte

JARVIS Banking Shield est un prototype de hackathon sur l'IA agentique et la cyber-résilience bancaire pour Rawbank. Il fonctionne uniquement sur des données synthétiques, et la monnaie est fictive (SIM, montants en centièmes). Objectif : livrer vite une application intégrée, stable, sécurisée, démontrable et honnête dans ses résultats.

Répartition :

- Codex traite le lot A : backend, scripts de démarrage, contrats API, tests côté serveur.
- Tu traites le lot B : la couche d'intégration du frontend, que tu connais.

## 2. Version de référence

- Dépôt : `https://github.com/JOSEPH19-cyber/jarvis-banking-shield.git`.
- Base : commit `f45818828ac529a58628497ea75358c05b2dae1a`, arbre `e4050942e291f1deeeae2ee85c8ee3fc178c83f9`, 126 fichiers suivis. Ajouter `docs/handoff/` une fois commité.
- Si l'équipe les a créées : étiquette `handoff-base-2026-12-19`, branche commune `integration`, ta branche `claude/lot-b`.

## 3. Première étape obligatoire (B0) : vérifier avant de modifier

1. Vérifier :
   - `git fetch origin` ;
   - `git status` (propre) ;
   - `git rev-parse HEAD` ;
   - `git log --oneline origin/integration -5`.

   Noter tout commit de Codex déjà fusionné dans `integration`.
2. Relire `docs/handoff/PROJECT_STATE.md` (sections 6 et 11), `API_INTEGRATION.md` (sections 3 et 6), `PARALLEL_WORK_PLAN.md` et `GIT_WORKFLOW.md`, ainsi que `docs/handoff/CODEX_VERIFICATION.md` s'il existe.
3. Exécuter :
   - `cd frontend && npm ci && npm run typecheck && npm run build` (attendu : succès) ;
   - `cd backend && .\.venv\Scripts\python.exe -m pytest` (attendu : 22 réussis, ou davantage si Codex a fusionné des tests).
4. Faire un parcours de référence en mode `api` :
   - backend lancé avec `JARVIS_SOC_TOKEN` ;
   - un rejeu de secours ;
   - un rejeu avec revue SOC et Valider ;
   - noter les valeurs affichées sur la Vue d'ensemble et le Centre de commandement.

   C'est la base de comparaison pour B1 et B2.
5. En cas de divergence avec les documents : s'arrêter et la signaler avant de modifier du code.

## 4. Ce qu'il faut savoir du frontend

Contrat unique :

- `src/api/service.ts` (`JarvisService`). Les pages ne connaissent que lui.
- `src/api/index.ts` choisit `httpService` ou `mockService` selon `DATA_MODE` (`src/api/config.ts`), dans cet ordre : `localStorage.jarvis.dataMode`, puis `VITE_DATA_MODE`, puis `mock` par défaut.

`src/api/httpService.ts` :

- Pilote `/agent/runs` : démarrage, état, arrêt.
- Ouvre le SSE avec `EventSource` sur `/agent/runs/{id}/stream?after=`.
- Transmet l'approbation SOC avec le Bearer de `sessionStorage.jarvis.api.socToken`.
- Stocke l'identifiant du rejeu et sa configuration dans `localStorage`.
- `DRAFT_RUN_ID = 'rejeu-a-demarrer'` désigne l'état avant tout rejeu.

`src/api/backend/projection.ts` (`RunProjection`) :

- Rejoue le journal en mémoire.
- Fournit le tableau de bord, les transactions, les comptes, les campagnes, le graphe, les expositions, les protections, les décisions, les alertes, les notifications, les rapports et l'activité.
- `stageIndex` pilote les 7 étapes (`src/mocks/stages.ts`).

`src/api/streamManager.ts` :

- Dernière séquence reçue, doublons ignorés.
- Reconnexion avec `after` : 6 essais, attente exponentielle plafonnée à 10 s.
- États : `idle`, `connecting`, `connected`, `reconnecting`, `disconnected`, `finished`.

`src/features/simulation/SimulationProvider.tsx` :

- Interroge l'état du rejeu toutes les 5 s en mode `api`.
- Regroupe les invalidations TanStack Query en une seule toutes les 600 ms (`invalidationMap` dans `queryKeys.ts`).

`src/features/simulation/roles.tsx` : matrice locale.

- `soc_analyst` : `ack_alerts`.
- `security_manager` : `approve_decisions`, `control_simulation`, `ack_alerts`.
- `admin` : `control_simulation`, `change_settings`, `ack_alerts`.

Mode `mock` : `src/mocks/engine.ts` simule tout dans le navigateur. Ce fichier est gelé.

## 5. Problèmes à corriger, avec leur emplacement exact

- Rejeu complet en environ 1 s : `openStream` applique chaque événement dès sa réception, et le backend émet tout le journal presque d'un coup.
- « Flux : Connecté » avant tout rejeu : `openStream` appelle `h.onOpen()` par `setTimeout` quand `id === DRAFT_RUN_ID`.
- Disponibilité du modèle contradictoire :
  - `getSystemStatus` calcule `model.available = reachable && !p?.degraded` (vrai en mode secours) ;
  - `RunProjection.getAgentState` calcule `modelAvailable = this.mode === 'llm' && !this.degraded`.
- « Montant frauduleux évité » : `getDashboard().prevented` et `listReports().amounts.prevented` additionnent les opérations dont `result !== 'completed'`, alors que les étiquettes de fraude n'existent pas côté API.
- Résultats toujours « Succès » : `toActionOutcome` renvoie `result: 'success'` codé en dur.
- « Automatique » : `mode: 'auto'` est codé en dur dans `getSystemStatus` et `getAgentState`.
- Gravité d'alerte (`confidence_index >= 0.8` → critique), statut de campagne et seuil critique `0.995` : ces valeurs sont déduites ou recopiées côté frontend. Il faut les signaler comme dérivées.
- Accusé de réception des alertes : stocké seulement en mémoire de la projection, il est perdu au rechargement.
- Notifications : le canal est toujours `null`.
- État « Actif » encore affiché jusqu'à 5 s après la fin d'un rejeu : `lastRunState` n'est mis à jour que par `fetchRun`.
- Parcours SOC : le secret se saisit avec le rôle `admin`, alors que seul `security_manager` peut valider.
- Filtre « Exposition via » (`exposed_via`) sans équivalent backend.
- Lots JavaScript lourds : `charts` 436 ko, `graph` 380 ko.

## 6. Tes tâches (lot B, exclusivement)

| ID | Prio | Objet | Fichiers autorisés | Dépendances |
|---|---|---|---|---|
| B1 | P0 | Lecture rythmée du journal | `src/api/httpService.ts`, `src/api/streamManager.ts`, `src/features/simulation/SimulationProvider.tsx`, `src/components/jarvis/SimulationControls.tsx`, `src/pages/DemoCenterPage.tsx` | aucune |
| B2 | P1 | Indicateurs honnêtes | `src/api/backend/projection.ts`, `src/api/httpService.ts`, `src/pages/OverviewPage.tsx`, `CommandCenterPage.tsx`, `AlertsPage.tsx`, `ShieldPage.tsx`, `src/utils/labels.ts` | après B1 si `httpService.ts` est en cours de modification |
| B3 | P0 | Mode `api` par défaut dans le code | `src/api/config.ts`, `src/layouts/ConnectionBanner.tsx` | même valeur que A2 (`frontend/.env.example`, fichier de Codex) |
| B4 | P1 | Tests frontend | `package.json`, `package-lock.json`, `vitest.config.ts` (nouveau), `src/**/__tests__/**` (nouveaux) | fixture A6 facultative |
| B5 | P1 | Parcours SOC | `src/features/simulation/roles.tsx`, `src/pages/SettingsPage.tsx`, `src/features/agent/DecisionCard.tsx`, `src/pages/CommandCenterPage.tsx` | aucune |
| B6 | P1 | Page Performances en mode `api` | `src/api/httpService.ts`, `src/api/backend/types.ts`, `src/pages/PerformancePage.tsx` | **après fusion de A5** |
| B7 | P1 | Jeton opérateur | `src/api/httpService.ts`, `src/pages/SettingsPage.tsx` | **après fusion de A3** |
| B8 | P2 | Chargement différé des pages lourdes | `src/routes/index.tsx` | aucune |
| B9 | P2 | Filtre de graphe adapté aux données | `src/pages/ShieldPage.tsx`, `src/features/shield/useGraphFilters.ts` | aucune |
| B10 | P2 | Mise à jour des documents de passation | `docs/handoff/*.md` sauf `CODEX_VERIFICATION.md` | après A1 |

Ordre recommandé : B3, B1, B2, B4, B5, puis B6 et B7 dès que Codex annonce la fusion de A5 et A3, puis B8, B9 et B10.

## 7. Critères d'acceptation

**B1 — Lecture rythmée du journal**

- Les événements SSE reçus sont mis en file. La projection les applique à un rythme réglable : ×1, ×2, ×4, ×8 et « instantané ».
- Il est possible de mettre en pause et de reprendre l'affichage.
- Au rythme ×1, les 7 étapes, les compteurs et le graphe progressent de façon visible, en 30 à 90 secondes pour un rejeu de graine 42.
- L'interface indique que l'on rejoue le journal du backend (« Lecture du journal »), et non que le moteur ralentit.
- Les boutons Pause et Vitesse ne sont plus refusés en mode `api` : ils agissent sur la lecture. Arrêter reste l'arrêt du rejeu backend.
- Un événement `approval` à l'état `pending` suspend la lecture. Il reste traitable pendant les 60 s réelles, avec un compte à rebours. La lecture reprend après la décision ou l'expiration.
- Rechargement, reprise par `after` et déduplication par séquence restent intacts. `streamManager.lastSeq` reste la séquence reçue ; la séquence appliquée est suivie à part.
- Aucun événement n'est perdu ni inventé. À la fin, la projection est identique à une application instantanée du journal, ce que B4 doit vérifier.

**B2 — Indicateurs honnêtes**

- « Connecté » ne s'affiche qu'avec un `EventSource` réellement ouvert. Avant tout rejeu, l'état affiché est « Aucun flux » (`idle`).
- La disponibilité du modèle est calculée en un seul endroit et affichée de la même façon partout :
  - en mode secours : « Aucun LLM — secours déterministe » ;
  - en mode `llm` sans `degraded` : « Fournisseur LLM actif » ;
  - en mode `llm` avec `degraded` : « Indisponible — bascule en secours ».
- En mode `api`, le libellé devient « Montant des opérations bloquées (simulé) », avec une aide qui précise l'absence d'étiquettes de fraude. Le mode `mock` garde son libellé, déjà signalé « Données simulées ».
- Le résultat d'intervention est dérivé de `result` et `verification` :
  - `completed` + `passed` → vérification réussie ;
  - `challenge_failed` → bloquée après échec ;
  - `suspended` → suspendue ;
  - sinon → exécutée.

  Il n'est plus jamais « Succès » par défaut.
- Le mode d'agent affiché est celui du rejeu (`fallback` ou `llm`). « Automatique » ou « Manuel » n'apparaissent pas en mode `api`.
- La gravité d'alerte et le statut de campagne déduits sont marqués comme tels (infobulle ou mention « déduit par la console »).
- L'état « Actif » passe à « En veille » dès la réception de `complete`, sans attendre le rafraîchissement de 5 s.
- Les accusés de réception d'alerte sont conservés en `localStorage` par rejeu.
- Le canal de notification absent s'affiche « non transmis par le backend ».

**B3 — Mode `api` par défaut**

- Sans `VITE_DATA_MODE` ni surcharge locale, `DATA_MODE` vaut `api`.
- Si `/health` est injoignable, le bandeau rouge propose explicitement « Passer en mode Mock (données simulées) ».
- Le mode Mock reste accessible, toujours signalé par le badge « Données simulées ».

**B4 — Tests frontend**

- Vitest (gratuit) installé, avec un script `npm test`.
- Tests de `RunProjection` sur un journal réel, soit la fixture A6, soit un journal enregistré sous `src/api/backend/__tests__/fixtures/`. Ils couvrent :
  - les compteurs du tableau de bord ;
  - les protections actives, expirées et retirées ;
  - le cycle d'approbation `pending → executed` ;
  - le statut de campagne ;
  - l'idempotence sur les doublons.
- Tests de `StreamManager` : doublons, reprise avec `after`, passage à `disconnected` après 6 échecs.
- Test de B1 : l'application rythmée et l'application instantanée donnent le même état final.
- `npm test`, `npm run typecheck` et `npm run build` sont verts.

**B5 — Parcours SOC**

- Le responsable de sécurité peut saisir et effacer le secret SOC de session sans changer de rôle. L'administrateur garde le changement de mode de données.
- Le secret reste en `sessionStorage` et n'est jamais affiché ni journalisé.
- La carte de décision en attente affiche un compte à rebours, calculé depuis `expires_unix`.
- Les erreurs 401, 409 et 503 sont expliquées en clair. Si le secret est absent alors qu'un rejeu en revue est en cours, l'interface le signale avant le clic.
- La matrice des rôles reste décrite comme une démonstration sans contrôle serveur.

**B6 — Page Performances en mode `api`**

- Dès que `GET /evaluations/latest` existe (A5), la page affiche les bras A, B et C, la ou les graines et la mention « données synthétiques, évaluation hors temps réel ».
- Un bouton lance `POST /evaluations` pour le rôle autorisé.
- Tant qu'aucune évaluation n'est disponible, l'état vide reste honnête.
- Le type ajouté dans `src/api/backend/types.ts` suit exactement `openapi.json`.

**B7 — Jeton opérateur**

- Si le backend exige le jeton opérateur (A3), Démarrer et Arrêter envoient le Bearer de session, et un 401 est expliqué en clair.
- Sans l'option côté backend, le comportement reste strictement inchangé.

**B8 — Chargement différé**

- `React.lazy` sur les pages Shield, Performances et Campagne.
- Le build n'a plus de lot unique supérieur à 400 ko pour la page d'accueil.
- Aucune régression du parcours.

**B9 — Filtre de graphe**

- Les cases à cocher de relation absentes des données courantes sont masquées ou désactivées, avec une explication.

**B10 — Documents de passation**

- Les documents de `docs/handoff/` reflètent l'état après tes fusions et celles de Codex : statuts, problèmes résolus, résultats de tests réels.

## 8. Tâches réservées à Codex (lot A) : ne pas y toucher

- A1 : vérification de la version.
- A2 : scripts de démarrage, `frontend/.env.example`, README racine, runbook de démonstration.
- A3 : authentification opérateur opt-in.
- A4 : faux fournisseur LLM et tests du mode `llm`.
- A5 : routes `/evaluations`.
- A6 : test de contrat SSE et fixture.
- A7 : documentation backend.
- A8 : outil de maintenance SQLite.

## 9. Fichiers

Tu peux modifier :

- `frontend/src/**`, sauf `src/mocks/engine.ts` ;
- `frontend/package.json`, `package-lock.json`, `vite.config.ts`, `tsconfig.json`, `vitest.config.ts` ;
- `docs/handoff/*.md`, sauf `CODEX_VERIFICATION.md`.

Ne modifie pas sans coordination :

- `backend/**` (y compris `API_CONTRACT.md` et `openapi.json`) ;
- `scripts/**`, `README.md` racine, `.gitignore` racine, `frontend/.env.example` ;
- `docs/DEMO_RUNBOOK.md`, `docs/handoff/CODEX_VERIFICATION.md` ;
- `src/mocks/engine.ts`, gelé pour les deux lots ;
- l'identité visuelle : `src/index.css`, `tailwind.config.js`, `src/features/theme/ThemeProvider.tsx`. Conserver le noir et jaune Rawbank et les modes clair et sombre.

Si une correction exige un changement backend : demander l'évolution à Codex, attendre la fusion, puis adapter le frontend. Ne jamais contourner une limite du backend par une valeur inventée.

## 10. Contrats API à respecter

- Routes utilisées : `/health`, `/agent/tools`, `/agent/runs` (POST), `/agent/runs/{id}`, `/agent/runs/{id}/stop`, `/agent/runs/{id}/stream`, `/agent/runs/{id}/approvals/{approval_id}/{approve|refuse}`. Ajouter `/evaluations*` (A5) et le Bearer opérateur (A3) une fois fusionnés.
- SSE : `event: agent` avec `{sequence, kind, mode, payload}`, `id:` égal à la séquence, puis `event: complete` avec `{"status": ...}`. Les clés de chaque `kind` sont dans `API_INTEGRATION.md` section 3.
- `src/api/backend/types.ts` reste le reflet exact du fil. La conversion se fait uniquement dans `projection.ts` et `httpService.ts`. Les pages ne dépendent que de `JarvisService`.
- Toute nouvelle donnée affichée doit venir du backend. Sinon, elle est présentée comme indisponible ou comme déduite par la console.

## 11. Contraintes de sécurité

- Un seul agent JARVIS. Aucune décision prise par le frontend : il affiche et transmet.
- Ne pas affaiblir la revue SOC, ni le délai de 60 s, ni la séparation des secrets. Le secret reste en `sessionStorage`, jamais dans une URL, un journal, la console ou un fichier.
- Pas de résultats fictifs en mode `api`. Ne présente jamais un résultat simulé comme mesuré sur des données Rawbank.
- Aucune dépendance payante. Aucun service externe à l'exécution : polices et bibliothèques locales via npm.
- Ne supprime aucune donnée locale sans autorisation explicite. `localStorage` de l'utilisateur : uniquement les clés `jarvis.*`.
- Commentaires en français, compréhensibles, sans emojis. Corrections ciblées plutôt que refontes.

## 12. Commandes

```powershell
# Backend (pour la recette, sans modifier backend/)
cd backend
$env:JARVIS_CORS_ORIGINS = 'http://localhost:5173,http://127.0.0.1:5173'
$env:JARVIS_SOC_TOKEN = Read-Host -MaskInput 'Secret SOC (24 caractères min.)'
.\.venv\Scripts\python.exe -m uvicorn jarvis.api:app --host 127.0.0.1 --port 8000

# Frontend
cd frontend
npm ci
$env:VITE_DATA_MODE = 'api'
npm run dev
npm run typecheck
npm run build
npm test            # après B4
```

Recette manuelle à chaque tâche :

- `/health` répond ;
- un rejeu de secours va jusqu'à « Simulation terminée » ;
- au rythme ×1, la progression est visible ;
- un rejeu avec revue SOC : Valider, puis état exécuté ;
- les 11 pages s'ouvrent sans erreur dans la console du navigateur ;
- rechargement en cours de rejeu ;
- mode Mock toujours fonctionnel et signalé.

## 13. Procédure Git

- Travaille uniquement sur `claude/lot-b`, ou sur des branches courtes issues de cette branche.
- Commits petits, en français, préfixés par l'identifiant de tâche, par exemple `B2 : unifier la disponibilité du modèle`.
- Synchronise par `git fetch origin` puis `git merge --no-ff origin/integration`, au moins à chaque session et après chaque fusion annoncée par Codex.
- Fusion vers `integration` uniquement par demande de fusion relue par l'autre développeur, après les tests de `GIT_WORKFLOW.md` section 8.
- B6 et B7 démarrent seulement après l'annonce du SHA de fusion de A5 et A3.
- Interdits :
  - push forcé ;
  - `reset --hard` ou rebase de branche partagée ;
  - fusion automatique non relue ;
  - copie d'un dossier sur un autre ;
  - commit de `node_modules`, `dist`, `*.tsbuildinfo`, `.env`, ZIP ou bases SQLite.
- En cas de conflit sur un fichier du lot A : arrêter et contacter l'équipe.
- `package-lock.json` en conflit : repartir de la version de `integration`, puis `npm install`.

## 14. Ce que tu dois rendre à chaque fusion

- Tâches traitées et fichiers modifiés.
- Commandes exécutées avec leurs résultats réels (tests, avertissements, taille des lots du build). N'invente aucun résultat ; signale ce qui n'a pas pu être vérifié.
- Captures ou description des écrans touchés, avant et après.
- Contrats consommés et limites restantes.

Arrête-toi après chaque fusion proposée et attends la validation de l'équipe avant la tâche suivante si elle touche un fichier partagé.
