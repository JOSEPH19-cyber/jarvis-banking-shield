# Manifeste de passation

Établi le 19 décembre 2026 par Claude Code, pendant l'audit de passation. Aucun commit, push, reset, rebase ni changement de branche n'a été effectué. Les seuls fichiers ajoutés au dépôt sont les documents de `docs/handoff/` (non commités).

## 1. Identité du dépôt

| Élément | Valeur |
|---|---|
| Dépôt distant `origin` | `https://github.com/JOSEPH19-cyber/jarvis-banking-shield.git` (public) |
| Dossier local | `D:\jarvis-banking-shield` (Windows) |
| Branche active | `feat/integration-backend` (suit `origin/feat/integration-backend`) |
| Commit de référence | `f45818828ac529a58628497ea75358c05b2dae1a` — « tsconfig : retirer baseUrl, obsolète depuis TypeScript 6 » — 2026-12-19 02:21 +0100 |
| Parent | `e808d32cb54a7e1a340be70031a7b2571e3df4ea` — « Intégration du backend FastAPI et adaptation du frontend » |
| Arbre | `e4050942e291f1deeeae2ee85c8ee3fc178c83f9` (126 fichiers suivis) |

Branches :

| Branche | Local | `origin` |
|---|---|---|
| `main` | `d3e5961` (fusion PR #1, frontend seul, sans backend) | `d3e5961` |
| `feat/identite-visuelle-rawbank` | `b368bc3` | `b368bc3` |
| `feat/integration-backend` | `f458188` | `f458188` (poussée le 2026-12-19 à 10:22) |

Historique :

1. `80857b4` : frontend initial.
2. `b368bc3` : identité Rawbank.
3. `d3e5961` : fusion dans `main`.
4. `e808d32` : intégration du backend.
5. `f458188` : correctif tsconfig.

## 2. État de synchronisation et modifications locales

- Les références locales et distantes sont identiques. `git ls-remote` vérifié pendant l'audit : `feat/integration-backend` = `f458188`, `main` = `d3e5961`. La version locale ne contient aucun commit absent de GitHub.
- Modifications non commitées : aucune. Les 126 fichiers suivis ont été comparés au commit, fins de ligne ignorées. La comparaison a été faite fichier par fichier, sans terminal Git sur le poste : relancer `git status` sur le poste confirmera l'index.
- Fichiers non suivis présents, tous couverts par les `.gitignore` :

| Fichier ou dossier | Taille | Nature | À transmettre |
|---|---|---|---|
| `elites.zip` | 24,7 Mo | Archive du dépôt backend d'origine (Grace), avec `.git`, `.venv`, `.venv-phase2`, `var/` | Non. Conserver sur le poste comme référence historique |
| `backend/.venv/` | — | Environnement Python 3.13.0 du poste | Non |
| `backend/var/dev.sqlite3` | 26 Mo | Base de démonstration locale (mise à jour le 19/12 à 09:22) | Non |
| `backend/.pytest_cache/`, `backend/tests/__pycache__/`, `backend/jarvis_banking_shield.egg-info/` | — | Caches et métadonnées générés | Non |
| `frontend/node_modules/`, `frontend/dist/`, `frontend/tsconfig.tsbuildinfo` | — | Dépendances et sorties de build | Non |
| `docs/handoff/*.md` | — | Présents documents | Oui, après commit validé |

Aucun fichier `.env` n'est présent à la racine, dans `backend/` ni dans `frontend/` (seulement les `.env.example`).

## 3. Contenu à transmettre

Le contenu de référence est exactement l'arbre `e4050942...` du commit `f458188`, plus `docs/handoff/` une fois commité sur `integration`.

Moyens de transmission, par ordre de préférence (procédures et vérifications dans GIT_WORKFLOW.md section 11) :

1. clone GitHub du dépôt de référence ;
2. bundle Git ;
3. ZIP produit par `git archive`.

À exclure de tout transfert : secrets, `.env`, `.venv*`, `node_modules`, `dist`, caches, bases SQLite, `elites.zip`, journaux.

## 4. Reproduire l'environnement

| Besoin | Version minimale ou vérifiée |
|---|---|
| Python | 3.11 ou ultérieur (3.13 vérifié) |
| Node.js / npm | Node 22.23.5 et npm 10.9.9 vérifiés pendant l'audit ; une version LTS récente convient |
| Git | toute version récente |
| Réseau | Accès PyPI et npm pour l'installation ; aucun accès réseau ensuite |
| LLM | Aucun requis. Le mode `llm` exige un fournisseur compatible Chat Completions (Ollama facultatif) |

Variables : voir PROJECT_STATE.md section 8. Le secret SOC est généré localement par chaque développeur et n'est jamais partagé dans le dépôt ni dans les messages.

Commandes : voir PROJECT_STATE.md section 9.

Résultats attendus sur un clone propre :

- `pytest` : 22 tests réussis ;
- `npm run typecheck` et `npm run build` : succès ;
- `python -m jarvis.evaluate --seed 314159` : seuil 0,970706, VP 13, FP 89.

## 5. Documents de passation

| Fichier | Contenu |
|---|---|
| `PROJECT_STATE.md` | État vérifié, architecture, inventaire des fonctionnalités, IA, commandes, résultats des tests, problèmes |
| `API_INTEGRATION.md` | Routes utilisées, journal SSE, authentification, CORS, écarts |
| `PARALLEL_WORK_PLAN.md` | Lots A (Codex) et B (Claude Code), propriété des fichiers, ordre d'intervention |
| `GIT_WORKFLOW.md` | Base commune, branches, synchronisation, revue, conflits, retour arrière, transfert |
| `CODEX_HANDOFF_PROMPT.md` | Prompt autonome pour Codex (lot A) |
| `CLAUDE_LOT_B_PROMPT.md` | Prompt autonome pour Claude Code (lot B) |
| `HANDOFF_MANIFEST.md` | Le présent manifeste |
