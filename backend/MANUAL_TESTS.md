# Recette globale de JARVIS

## Préparation

Sur ce poste, utiliser `.venv-phase2`. Sur un autre poste, créer un environnement Python 3.13 et installer `python -m pip install -e '.[test]'`. Démarrer un seul worker Uvicorn. Les variables doivent être renseignées dans le terminal du serveur avant son démarrage.

```powershell
$env:JARVIS_DB = 'var/recette.sqlite3'
$env:JARVIS_CORS_ORIGINS = 'http://localhost:5173,http://127.0.0.1:5173'
$env:JARVIS_SOC_TOKEN = Read-Host -MaskInput 'Secret SOC local (au moins 24 caractères)'
.\.venv-phase2\Scripts\python.exe -m uvicorn jarvis.api:app --host 127.0.0.1 --port 8000
```

Ouvrir [Swagger local](http://127.0.0.1:8000/docs). Le frontend utilise `http://127.0.0.1:8000` comme URL de base, en déclarant son origine exacte dans le CORS. Les montants sont en centièmes de SIM, unité fictive sans valeur bancaire.

| Test et objectif | Préconditions et commande exacte | Réussite attendue et erreurs possibles |
|---|---|---|
| **1. Scénarios et comptes** | Dans Swagger, `POST /scenarios` avec `{"seed":42,"account_count":5,"transaction_count":8}`. Appeler `GET /scenarios/{id}/accounts?limit=2`, puis `?after=ACC-00002&limit=2`. Répéter le POST. | Même scénario, pages sans doublon, reprise à `ACC-00003`. 404 si l’ID est inconnu, 422 pour un volume invalide. |
| **2. Flux bancaire** | Exécuter `curl.exe -N "http://127.0.0.1:8000/scenarios/<id>/stream?after=6"` sur le scénario précédent. | Séquences 7 et 8 et événement `complete`. 422 pour un curseur négatif. |
| **3. Détection** | Dans Swagger, `POST /analyses` avec `{}`, puis `GET /analyses/{run_id}/detections?limit=5` et `GET /analyses/{run_id}/campaigns`. | Scores, facteurs et preuves consultables. Le score représente un rang d’anomalie. 404 avec un ID inconnu. |
| **4. Graphe et protections** | `POST /shield/runs` avec `{}`. Lire `GET /shield/runs/{run_id}/campaigns`, puis `/campaigns/{campaign_id}/graph` et `/exposures?status=exposed` sous ce même rejeu. | Relations, provenance et comptes exposés visibles. Le sous-graphe renvoie 404 à un `at` antérieur à la confirmation. |
| **5. JARVIS hors ligne** | `POST /agent/runs` avec `{"mode":"fallback"}`. Lire `curl.exe -N "http://127.0.0.1:8000/agent/runs/<run_id>/stream"`. | Observer les lots de transactions, anomalies, instantané de risque, outils, plan, décisions puis rapport. Vérifier que les suspensions automatiques sont refusées. 409 si un rejeu est actif. |
| **6. Approbation SOC** | Préparer Swagger et le jeton avant de démarrer. `POST /agent/runs` avec `{"mode":"fallback","human_review":true}`. Suivre le SSE, puis copier l’ID `pending`. Cliquer sur **Authorize** dans Swagger et saisir le secret dans le champ Bearer. Appeler `POST /agent/runs/{run_id}/approvals/{approval_id}/approve` dans les 60 s. | `pending → approved → executed` si les preuves satisfont de nouveau la politique. Une seconde approbation identique ne crée aucune exécution supplémentaire. 401 sans jeton, 503 si configuration absente, 409 si délai dépassé ou décision contradictoire. |
| **7. Refus et expiration** | Refaire le test 6 dans un nouveau rejeu, appeler le même chemin avec `refuse`. Refaire et attendre plus de 60 s. | Respectivement `refused` puis `expired`. Aucune suspension pour la demande correspondante. |
| **8. Arrêt et persistance** | Pendant la pause du test 6, appeler `POST /agent/runs/{run_id}/stop`. Redémarrer Uvicorn et relire `GET /agent/runs/{run_id}/events?kind=approval`. | La demande expire. La dernière décision et les preuves restent lisibles. Un rejeu interrompu par arrêt du serveur est marqué `failed`, avec son journal consultable. |
| **9. Notifications et rapports** | Après un rejeu, lire `GET /agent/runs/{run_id}/events?kind=report` et `?kind=notification`. Pour contrôler systématiquement une récidive, exécuter `.\.venv-phase2\Scripts\python.exe -m pytest tests/test_agent.py -q`. | Rapport avec faits, hypothèses et recommandations. Une notification simulée apparaît uniquement si les conditions de répétition sont remplies. Une liste vide est possible dans un rejeu. |
| **10. Fournisseur configuré** | Configurer les variables décrites dans le README. Exécuter `.\.venv-phase2\Scripts\python.exe -m jarvis.llm_probe`, puis `POST /agent/runs` avec `{"mode":"llm"}`. | La sonde valide un appel structuré réel. Vérifier des événements `tool` en mode `llm`. Un timeout, une configuration absente ou un appel invalide déclenchent le secours, marqué `fallback`. |
| **11. Comparaison** | `.\.venv-phase2\Scripts\python.exe -m jarvis.evaluate_agent`. | Trois graines avec A réactif, B bouclier et C JARVIS déterministe, sans décision humaine. Comparer les volumes, les montants, la friction, les refus et le temps de traitement avec TESTING. |

Le rejeu produit ses événements à partir d’un lot synthétique chargé et scoré au lancement. Le SSE restitue la progression du rejeu et le moteur avance à l’horloge simulée. Seul le délai d’approbation est en temps réel.
