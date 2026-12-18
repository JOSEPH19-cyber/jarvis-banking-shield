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
| `api` | Backend FastAPI (`VITE_API_BASE_URL`, défaut `http://127.0.0.1:8000`). |

Configuration : copier `.env.example` en `.env`, ou basculer depuis **Paramètres → État des connexions** (administrateur).
Aucune clé ni secret n'est nécessaire.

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

Routes démontrées : `POST /scenarios`, `GET /scenarios/{id}/stream?after=`.
Les autres routes de `httpService.ts` suivent le **contrat proposé** (section 21 du cahier des charges) et
doivent être validées avec l'OpenAPI du backend (`/docs`). Une route absente affiche un état d'erreur explicite,
jamais des données inventées. Montants en unités mineures ; décimales déduites de la devise (ISO 4217).
