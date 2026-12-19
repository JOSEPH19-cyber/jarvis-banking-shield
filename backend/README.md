# JARVIS Banking Shield

Prototype universitaire de cyber-résilience bancaire. Le JARVIS Predictive Shield vise à protéger les comptes exposés avant leur premier incident. Les phases 1 et 2 fournissent le rejeu local, un simulateur enrichi, la détection d’anomalies par Isolation Forest et la corrélation de campagnes candidates. Les résultats et explications de démonstration sont conservés dans SQLite.

## Lancement sous PowerShell

Python 3.11 ou ultérieur est requis. La phase 2 a été exécutée avec Python 3.13.1 et scikit-learn 1.9.1.
Sur le poste de vérification, l’environnement prêt à l’emploi pour la phase 2 est `.venv-phase2`. Utiliser cet environnement à la place de `.venv` pour reproduire les versions testées.

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -e '.[test]'
.\.venv\Scripts\python.exe -m uvicorn jarvis.api:app --host 127.0.0.1 --port 8000
```

Dans un deuxième terminal, créer un scénario puis lire ses premiers événements.

```powershell
$scenario = Invoke-RestMethod -Method Post -Uri http://127.0.0.1:8000/scenarios -ContentType application/json -Body '{"seed":42,"account_count":1000,"transaction_count":2000}'
Invoke-RestMethod "http://127.0.0.1:8000/scenarios/$($scenario.id)/transactions?limit=5"
curl.exe -N "http://127.0.0.1:8000/scenarios/$($scenario.id)/stream?interval_ms=200"
```

La documentation interactive est disponible à [localhost:8000/docs](http://127.0.0.1:8000/docs) et charge les ressources Swagger depuis un CDN. Les commandes de rejeu ci-dessus et le schéma `/openapi.json` fonctionnent hors connexion après installation. Le flux fini émet un événement `complete`. Un client EventSource doit fermer la connexion à sa réception. Le curseur `after` ou l’en-tête `Last-Event-ID` reprend après le dernier événement traité.

Le stockage par défaut est `var/demo.sqlite3`. Pour le modifier, définir `$env:JARVIS_DB` avant le démarrage. Le fichier `.env.example` référence la variable disponible. Le lancement standard utilise l’environnement du processus.

## Détection et corrélation

L’analyse enrichie calcule un lot chronologique distinct du rejeu SSE de phase 1. Le lot est enregistré avant que l’API ne rende la main.

```powershell
$analysis = Invoke-RestMethod -Method Post -Uri http://127.0.0.1:8000/analyses -ContentType application/json -Body '{"seed":42,"accounts":1000,"history":36,"per_split":4,"live_per_account":2}'
$uri = "http://127.0.0.1:8000/analyses/$($analysis.run_id)"
Invoke-RestMethod "$uri/detections?limit=5"
Invoke-RestMethod "$uri/campaigns" | ConvertTo-Json -Depth 12
```

`GET /analyses/{run_id}` expose les paramètres et la version du modèle. `GET /analyses/{run_id}/detections/{event_id}` retrouve une explication individuelle. La liste paginée accepte `after`, qui reprend après la dernière `sequence` lue. Les volumes indiquent des cibles par compte. Le simulateur fait varier le nombre d’événements selon la cadence du client et ajoute des événements de contrôle aux flux de démonstration et d’évaluation.

Pour reproduire l’évaluation, utiliser la commande ci-dessous. L’évaluateur calcule les métriques en mémoire, hors API et sans écrire dans SQLite.

```powershell
.\.venv\Scripts\python.exe -m jarvis.evaluate --seed 314159
.\.venv\Scripts\python.exe -m pytest
```

Le score est le rang de l’atypicité d’une opération par rapport à l’entraînement. Une alerte invite à examiner une opération. L’indice de confiance d’une campagne résume la force opérationnelle du rapprochement et ne mesure pas une probabilité.

## Predictive Shield

Dans l’environnement utilisé pour les tests, lancer `.\.venv-phase2\Scripts\python.exe -m uvicorn jarvis.api:app --host 127.0.0.1 --port 8000`. Sur un nouveau poste, l’installation du projet inclut NetworkX.

```powershell
$run = Invoke-RestMethod -Method Post -Uri http://127.0.0.1:8000/shield/runs -ContentType application/json -Body '{}'
$url = "http://127.0.0.1:8000/shield/runs/$($run.run_id)"
$campaign = (Invoke-RestMethod "$url/campaigns").campaigns[0]
$focus = "$url/campaigns/$($campaign.campaign_id)"
Invoke-RestMethod "$focus/graph"
Invoke-RestMethod "$focus/exposures?status=exposed"
Invoke-RestMethod "$url/decisions"
.\.venv-phase2\Scripts\python.exe -m jarvis.evaluate_shield
```

Le [contrat frontend](API_CONTRACT.md) décrit les objets, les vues à un instant donné et le CORS local. Le [schéma OpenAPI exporté](openapi.json) est utilisable par les générateurs de clients. L’expérience A/B utilise le même détecteur pour les deux modes. Le mode réactif applique des critères transactionnels, et le mode bouclier ajoute les protections prospectives.

## JARVIS · Démonstration phase 4

Lancer Uvicorn en local avec un seul worker, puis ouvrir un second terminal.

```powershell
$agent = Invoke-RestMethod -Method Post -Uri http://127.0.0.1:8000/agent/runs -ContentType application/json -Body '{"mode":"fallback"}'
$url = "http://127.0.0.1:8000/agent/runs/$($agent.id)"
curl.exe -N "$url/stream"
Invoke-RestMethod "$url/events?kind=report" | ConvertTo-Json -Depth 20
Invoke-RestMethod "$url/events?kind=decision" | ConvertTo-Json -Depth 10
```

Le mode hors ligne utilise le même catalogue et la même politique par une sélection déterministe. Pour essayer un fournisseur compatible Chat Completions, définir `JARVIS_LLM_URL` (URL complète), `JARVIS_LLM_MODEL` et, si nécessaire, `JARVIS_LLM_KEY` dans l’environnement Uvicorn puis passer `"mode":"llm"`. HTTP est autorisé pour un fournisseur de boucle locale. Les autres fournisseurs exigent HTTPS. N’utiliser que des données synthétiques. Les secrets sont lus depuis l’environnement et ne figurent pas dans les événements.

Pour interrompre un rejeu, appeler `POST $url/stop`. Les nouvelles propositions et notifications s’arrêtent à la prochaine vérification. Les opérations de fin déjà engagées, comme l’expiration, restent journalisées.

## Recette 4.1 et choix du fournisseur

Suivre [MANUAL_TESTS.md](MANUAL_TESTS.md) pour la démonstration interactive, la recette frontend et la vérification du contrôle SOC. Le secret SOC local et la clé LLM sont distincts. Saisir les secrets dans le terminal local via `Read-Host -MaskInput`, jamais dans un fichier versionné. Exemple pour l’option hébergée, à configurer avant Uvicorn.

```powershell
$env:JARVIS_LLM_URL = 'https://api.openai.com/v1/chat/completions'
$env:JARVIS_LLM_MODEL = 'gpt-5.4-mini'
$env:JARVIS_LLM_KEY = Read-Host -MaskInput 'Clé API du projet'
.\.venv-phase2\Scripts\python.exe -m jarvis.llm_probe
```

- **Hébergé** · GPT‑5.4 mini est une option compatible. Compter 0,75 USD par million de jetons d’entrée et 4,50 USD par million de jetons de sortie au tarif standard publié. Il faut une connexion réseau, une clé API du projet et une facturation active. [Fiche du modèle et tarifs](https://developers.openai.com/api/docs/models/gpt-5.4-mini)
- **Local** · Ollama et un modèle avec appels d’outils, par exemple `qwen3`, utilisent une URL de boucle locale `http://127.0.0.1:11434/v1/chat/completions` et le nom du modèle installé. L’installation et le téléchargement initial nécessitent du réseau. L’inférence locale n’a pas de facturation API par jeton et dépend de la mémoire et des performances du poste. Vérifier la compatibilité de la version choisie avec la sonde. [Appels d’outils](https://docs.ollama.com/capabilities/tool-calling) · [Compatibilité OpenAI](https://docs.ollama.com/api/openai-compatibility)
- **Secours** · Le mode `fallback` fonctionne hors ligne après installation des dépendances et n’engage aucun coût de fournisseur.

La sonde effectue une vraie requête de modèle et vérifie un appel d’outil structuré sans action. Le rejeu plafonne les appels par fournisseur, la taille du contexte et la sortie de chaque requête. Le coût effectif dépend des jetons facturés par le service.

Pour analyser l’écart A/B/C en variant les contraintes de manière appariée, lancer `.\.venv-phase2\Scripts\python.exe -m jarvis.evaluate_agent --diagnostic`. Les seuils et les graines sont inchangés. Le détail par transaction et les limites sont consignés dans [TESTING.md](TESTING.md).

Consulter [ARCHITECTURE.md](ARCHITECTURE.md), [DECISIONS.md](DECISIONS.md), [TESTING.md](TESTING.md) et [PROGRESS.md](PROGRESS.md).
Le [guide du code](GUIDE_CODE.md) présente les modules et suit une transaction jusqu’au rapport d’incident.
