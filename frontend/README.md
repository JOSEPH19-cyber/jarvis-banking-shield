# JARVIS Banking Shield — Frontend

Console SOC du prototype **JARVIS Banking Shield** (Hackathon) : protection proactive et adaptative
des systèmes transactionnels bancaires. *Anticiper la menace. Protéger le client. Préserver la banque.*

> Prototype de démonstration : identité visuelle propre à JARVIS, ce n'est pas une application officielle d'une banque.

## Lancer l'application

```bash
npm install        # première fois uniquement
npm run dev        # http://localhost:5173
```

Autres commandes : `npm run build` (production, dossier `dist/`), `npm run preview`, `npm run typecheck`.

## Modes de données

| Mode | Description |
|---|---|
| `mock` (défaut) | Simulateur local (`src/mocks/engine.ts`) : 1 000 comptes synthétiques, flux d'événements séquencés, 4 scénarios. **Données simulées, clairement signalées dans l'interface.** |
| `api` | Backend FastAPI du dossier `../backend` (`VITE_API_BASE_URL`, défaut `http://127.0.0.1:8000`). |

Configuration : copier `.env.example` en `.env`, ou basculer depuis **Paramètres → État des connexions** (administrateur).
Aucune clé n'est nécessaire. Le secret SOC facultatif (validation humaine) se saisit dans **Paramètres → Contrôle SOC** et reste dans l'onglet.

## Architecture

```
src/
├── api/            # Couche de services : contrat JarvisService, mockService, httpService, flux SSE
├── mocks/          # Simulateur (backend simulé) et étapes du scénario
├── types/          # Modèles TypeScript (Account, Transaction, Campaign, GraphNode, …)
├── components/     # common (UI de base), charts, graph (Cytoscape), tables, jarvis
├── features/       # Logique par domaine (simulation, agent, shield, transactions, campaigns)
├── layouts/        # Barre latérale, en-tête, bandeau de connexion
├── pages/          # 11 espaces + détails campagne / rapport
├── routes/         # React Router
├── hooks/, utils/
```

Les composants ne dépendent que de l'interface `JarvisService` (`src/api/service.ts`) :
remplacer le mode Mock par l'API ne modifie aucun composant.

### Temps réel (SSE)

`src/api/streamManager.ts` conserve la dernière séquence reçue, ignore les doublons, se reconnecte avec
`?after=<séquence>` (backoff exponentiel) et expose les états *Connecté / Reconnexion / Déconnecté / Simulation terminée*.
Les événements déclenchent l'invalidation ciblée des requêtes TanStack Query (`src/api/queryKeys.ts`).

### Contrat d'intégration backend

Le frontend s'adapte au contrat du backend (`../backend/API_CONTRACT.md`, `../backend/openapi.json`).
En mode `api`, le « scénario » de l'interface est un **rejeu JARVIS** :

| Action dans l'interface | Appel backend |
|---|---|
| Démarrer / Rejouer | `POST /agent/runs` (`seed`, `accounts` 30–3 000, `mode` `fallback`\|`llm`, `human_review` si un secret SOC est saisi). 409 si un rejeu est déjà actif. |
| Arrêter | `POST /agent/runs/{id}/stop` (le backend ne propose ni pause ni vitesse). |
| État de la simulation | `GET /agent/runs/{id}` |
| Toutes les vues | `GET /agent/runs/{id}/stream?after=` (SSE `agent` puis `complete`) |
| Valider / Refuser une décision SOC | `POST /agent/runs/{id}/approvals/{approval_id}/approve\|refuse` avec `Authorization: Bearer <secret>` |
| Paramètres → services | `GET /health`, `GET /agent/tools` |

`src/api/backend/projection.ts` rejoue le journal (transactions, observations, alertes, instantanés de risque,
outils, plans, décisions, résultats, revues, notifications, rapports, indicateurs) et le convertit vers les
modèles de l'interface. Ce que le backend ne fournit pas reste vide plutôt qu'inventé : profil client détaillé,
canal des opérations non analysées, canal des notifications, taux d'opérations légitimes et évaluation A/B
(`python -m jarvis.evaluate_agent`, hors API). L'accusé de réception des alertes est local à la session.
Montants : `amount_minor` en centièmes de **SIM**, unité fictive sans code ISO. L'indice d'exposition (0–1 côté
backend) est affiché sur 100.
