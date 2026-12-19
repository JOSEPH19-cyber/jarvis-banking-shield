# Tests

## Diagnostic A/B/C · Phase 4.1

Reproduire avec `.\.venv-phase2\Scripts\python.exe -m jarvis.evaluate_agent --diagnostic`. Les trois graines réservées, observations, réponses simulées, modèles et seuils sont identiques à l’évaluation 4.1. Le diagnostic fait varier seulement le plafond, la sélection ou l’autorisation critique. Les scénarios à autorisation critique partagée exécutent en mémoire le même prédicat que A/B. Ce contrôle expérimental ne passe ni par le rôle SOC ni par une route de production.

| Configuration | Fraudes empêchées | Montant évité (centièmes SIM) | Comptes légitimes protégés | Friction légitime |
|---|---:|---:|---:|---:|
| Réactif A, autorisation critique historique | 7 | 238 649 | 0 | 0 |
| Bouclier B, sans plafond, autorisation critique historique | 11 | 321 017 | 22 | 4 |
| Bouclier, sans plafond, sans SOC | 4 | 82 368 | 22 | 4 |
| Bouclier, 5 protections classées par exposition, sans SOC | 4 | 82 368 | 8 | 4 |
| Bouclier, 5 protections par identifiant de compte, sans SOC | 2 | 37 957 | 10 | 2 |
| JARVIS fallback, 5 protections, sans SOC (C) | 4 | 82 368 | 8 | 4 |
| JARVIS fallback, sans plafond et sans SOC | 4 | 82 368 | 22 | 4 |
| Bouclier, 5 protections classées, autorisation critique partagée | 11 | 321 017 | 8 | 4 |
| JARVIS fallback, 5 protections, autorisation critique partagée | 11 | 321 017 | 8 | 4 |

Le diagnostic comprend aussi JARVIS sans plafond et avec autorisation critique partagée. Il retrouve 11 fraudes empêchées. Les 5 982 opérations légitimes se terminent dans tous les bras. B et C identifient chacun huit comptes avant leur premier incident dans le jeu synthétique, même lorsque cinq protections seulement peuvent être proposées par campagne.

### Attribution transactionnelle

| Graine | Suspendues par A et B, terminées dans C sans SOC | Refusées par la vérification chez B et C, terminées dans A |
|---|---|---|
| 271828 | `evaluation-0001986`, `evaluation-0001985`, `evaluation-0001990` | `shield-after-1`, `shield-after-0` |
| 161803 | `evaluation-0001965`, `evaluation-0001955`, `evaluation-0001963`, `shield-after-4` | `shield-after-0`, `shield-after-1` |
| 8675309 | Aucune | Aucune |

Les sept suspensions représentent 238 649 centièmes de SIM. Le budget de cinq protège 14 comptes légitimes de moins sans perte de blocage dans ces trois rejeux. À budget constant et sans autorisation critique, sélectionner par identifiant rate deux refus de vérification que le classement par exposition conserve. À sélection et autorisation identiques, le relais par les outils de JARVIS ne fait perdre aucun blocage observé. Les refus des bras A/B incluent des sondes de politique. Ils ne sont pas tous des refus SOC ni des fraudes empêchées.

Les correctifs ne changent pas ces résultats. La demande SOC ne s’ouvre qu’après un contrôle préalable de l’éligibilité critique, et la politique contrôle de nouveau les preuves après accord. Une protection déjà active ne consomme plus la sélection du fallback. La déduplication des verdicts tient compte de l’autorisation et tolère la permutation des preuves. Le rapport relie une issue à sa décision effective ou à la transaction de la demande SOC, y compris lorsqu’un refus laisse la transaction se terminer.

Vérification finale : **22 tests réussis en 17,50 s**. Le test SOC parcourt la demande, l’exécution, la décision et la transaction dans le rapport. Le test de politique contrôle qu’un premier refus n’empêche pas une nouvelle validation après autorisation, sans dupliquer la décision lorsque l’ordre des preuves change. L’export OpenAPI correspond au schéma généré. La suite conserve un avertissement AnyIO/Pytest.

## Phase 4.1 · A/B/C

Commande `.venv-phase2\Scripts\python.exe -m jarvis.evaluate_agent`. Trois graines à 1 000 comptes, événements et scores partagés. C utilise le secours sans accord SOC interactif. Le chronométrage porte sur le rejeu, avec les écritures du journal pour C. Il exclut l’apprentissage et le transport HTTP.

| Mesure agrégée | A réactif | B bouclier | C agent secours |
|---|---:|---:|---:|
| Fraudes empêchées | 7 | 11 | 4 |
| Montants évités, unités mineures | 238 649 | 321 017 | 82 368 |
| Comptes signalés avant incident | 0 | 8 | 8 |
| Comptes légitimes sous protection | 0 | 22 | 8 |
| Opérations légitimes avec friction | 0 | 4 | 4 |
| Opérations légitimes terminées | 5 982 | 5 982 | 5 982 |
| Refus journalisés | 3 | 6 | 10 |
| Temps du rejeu par graine | 68–88 ms | 75–89 ms | 2,84–3,88 s |

Fraudes empêchées par graine A/B/C : 3/5/2, 4/6/2 et 0/0/0. Les délais d’anticipation B et C vont de 36 minutes à 5 h 05. Un compte identifié peut dépasser le budget d’application des protections. Les règles critiques de C sans SOC et le nombre réduit de protections sont des différences du protocole. Cette comparaison ne mesure ni un fournisseur LLM ni l’efficacité d’une équipe SOC humaine.

La sonde `python -m jarvis.llm_probe` a renvoyé `available=false` sur ce poste car les variables fournisseur sont absentes. Aucun appel à un véritable modèle n’a été validé sur ce poste.

Suite finale : **21 tests réussis en 26,23 s**. Les ajouts vérifient la pagination, l’absence de configuration SOC, le refus sans jeton, l’exécution après approbation et revérification, l’idempotence, l’expiration et l’impossibilité de contourner la politique avec des preuves insuffisantes. AnyIO signale un avertissement de compatibilité future avec Pytest.

## Phase 4 · JARVIS

`.venv-phase2\Scripts\python.exe -m pytest -q -o faulthandler_timeout=40` a donné **18 tests réussis** sur Python 3.13.1. La suite inclut les 16 tests de régression précédents et deux tests agentiques. L’intégration vérifie une campagne à 1 000 comptes, l’indisponibilité simulée du fournisseur, le passage en secours, les protections temporaires, le refus des suspensions, la revue humaine journalisée, le retrait après vérification, le rapport, le SSE et la persistance. Le modèle scripté vérifie les appels structurés, le rejet des paramètres supplémentaires, l’arrêt et la notification après répétition d’incidents pertinents.

La suite signale un avertissement AnyIO/Pytest de compatibilité future. Les tests API Windows s’exécutent hors du bac à sable pour permettre le socket local d’asyncio. Le fournisseur de production ou un modèle local réel reste à valider avec la configuration de l’équipe. La phase 4 ne publie pas de nouveaux résultats A/B.

## Phase 3 · Comparaison appariée

Trois graines, 1 000 comptes par rejeu. Les deux bras partagent les observations, le détecteur, les résultats conditionnels des vérifications et les règles transactionnelles. Le bras B ajoute la protection prospective. Les étiquettes servent uniquement à mesurer les résultats.

| Graine | Comptes identifiés à l’avance B | Anticipation (s) | Comptes légitimes protégés B | Fraudes empêchées A / B | Montants évités A / B (unités mineures) | Friction légitime A / B | Écart B−A (µs/opération) |
|---|---:|---|---:|---|---|---|---:|
| 271828 | 3 | 2580, 2640, 7320 | 8 | 3 / 5 | 174243 / 200127 | 0 / 2 | −0,29 |
| 161803 | 3 | 2160, 2580, 6900 | 8 | 4 / 6 | 64406 / 120890 | 0 / 2 | +2,92 |
| 8675309 | 2 | 11280, 18300 | 6 | 0 / 0 | 0 / 0 | 0 / 0 | +1,48 |

Les deux bras ont terminé les 5 982 opérations légitimes. La friction compte les vérifications ou suspensions légitimes. Le chronométrage couvre le rejeu Python en mémoire et exclut l’entraînement, HTTP et SQLite. L’écart négatif observé illustre la variabilité du chronométrage. Une identification précoce peut précéder une tentative de plus longtemps que la protection ne reste active. Ce benchmark synthétique ne mesure pas la performance en production.

Reproduction avec `.\.venv-phase2\Scripts\python.exe -m jarvis.evaluate_shield`. La reproduction de phase 2 à la graine 314159 a retrouvé 13 vrais positifs, 89 faux positifs, 1 891 vrais négatifs et 8 faux négatifs.

Vérification finale avec Python 3.13.1 et NetworkX 3.7 : 16 tests réussis en 13,76 s, dont les 11 tests des phases précédentes. AnyIO a émis un avertissement de compatibilité future avec Pytest. Les tests HTTP d’intégration couvrent le contrat CORS, le rejeu idempotent, la lecture après redémarrage et l’absence de campagne avant sa confirmation.

```powershell
.\.venv\Scripts\python.exe -m pytest
```

Les critères de phase 1 couvrent le rejeu reproductible, la variation avec la graine, le volume de comptes, la persistance, la création idempotente, l’annulation atomique en cas d’échec, les entrées API invalides et la reprise SSE. Les bases de test sont temporaires.

## Résultat vérifié sous Windows

`python -m pytest -o faulthandler_timeout=10` avec le Python de `.venv` a donné **5 tests réussis** sous Python 3.11.6. Starlette a émis un avertissement de dépréciation concernant AnyIO. Les tests API ont été exécutés hors du bac à sable, qui bloquait le socket interne d’asyncio.

Un test de démarrage Uvicorn sur la boucle locale a également réussi. Vérifications effectuées sur une base temporaire via HTTP réel : santé, création du scénario par défaut et reprise SSE après la transaction 1 998 jusqu’à l’événement de fin.

## Protocole d’évaluation de phase 2

La graine de démonstration est 42. L’évaluation rapportée utilise la graine réservée 314159, 1 000 comptes et les volumes nominaux 36, 4 et 2. Le seuil a été calculé sur la partition de validation selon la règle fixée à 96 %. La détection a été exécutée avant la jointure aux étiquettes de la partition d’évaluation. Cette mesure est transactionnelle. Une alerte sur une opération légitime est un faux positif, même si l’opération est atypique et ne déclenche aucune décision de fraude.

| Mesure | Résultat |
|---|---:|
| Fraudes signalées | 13 |
| Alertes légitimes | 89 |
| Opérations légitimes sous le seuil | 1 891 |
| Fraudes sous le seuil | 8 |
| Précision | 12,75 % |
| Rappel | 61,90 % |
| Taux de faux positifs | 4,49 % |
| Campagnes candidates | 1 |

Seuil calculé sur cette exécution : 0,970706. Le jeu contient 2 001 transactions, dont 21 fraudes injectées. Les résultats décrivent ce générateur, cette graine et cette version du modèle. Les signaux, les habitudes et le taux de fraude n’ont pas été estimés sur des données bancaires réelles. La règle de campagne privilégie une concentration sur un bénéficiaire rare. Elle peut manquer des campagnes dispersées ou regrouper des clients lors d’un événement légitime rare. L’évaluation A/B des interventions et ses seuils de réussite relèvent des phases ultérieures.

## Environnement phase 2

Exécution de référence avec Python 3.13.1, scikit-learn 1.9.1, NumPy 2.2.2 et SciPy 1.18.1. FastAPI 0.115.14, Uvicorn 0.34.3, HTTPX 0.28.1 et Pytest 9.2.0 ont été installés dans l’environnement local de vérification. Le premier téléchargement des dépendances scientifiques sous Python 3.11 a expiré. La vérification a utilisé l’installation Python 3.13 et ses bibliothèques scientifiques déjà disponibles sur ce poste.

`.venv-phase2\Scripts\python.exe -m pytest -o faulthandler_timeout=20` a donné **11 tests réussis**, dont les cinq tests de régression de la phase 1. Les six nouveaux tests couvrent les périodes et la reproductibilité, le même montant sur deux profils, l’exclusion des événements futurs, le recours à la cohorte, la corrélation, les ressemblances bénignes et la lecture d’une explication après redémarrage. AnyIO a émis un avertissement de compatibilité avec une version future de Pytest. Les tests API ont été exécutés hors du bac à sable pour permettre le socket interne de la boucle asyncio sous Windows.

L’API reste limitée à la boucle locale par la commande documentée. L’authentification, les quotas, le contrôle d’accès multiutilisateur et la politique de rétention des analyses restent à mettre en œuvre avant toute exposition réseau. Aucun secret ni étiquette d’évaluation n’est retourné par l’API d’analyse.

Un test HTTP réel sous Uvicorn a validé la création de l’analyse de démonstration sur 1 000 comptes et la lecture de la campagne `C-be90767a2065bd944f00` et de l’explication `demo-0001981`. La campagne contient neuf comptes et la transaction présente un score de 0,993762.
