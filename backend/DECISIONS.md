# Décisions

| Décision | Motif |
|---|---|
| FastAPI, SQLite et Python 3.11 | Socle local conforme au cadrage. |
| Scénario par défaut de 1 000 comptes et 2 000 transactions | Volume de comptes validé, nombre de transactions choisi pour le rejeu initial. Les deux sont configurables. |
| Identifiant dérivé de la version du générateur, de la graine et du volume | La création peut être répétée sans dupliquer les données. Une évolution incompatible du générateur devra versionner l’identifiant. |
| Horloge fixe et flux SSE fini | Rejeu comparable d’une exécution à l’autre, avec reprise par numéro de séquence. |
| Service lié à l’interface de boucle locale | Phase de fondations destinée au poste de démonstration. L’API actuelle ne comporte pas d’authentification ni de quotas multiutilisateurs. |
| Adaptateur LLM et interface reportés à leurs phases | Le socle fonctionne sans fournisseur externe après installation des dépendances. |
| Profils gelés sur 90 jours de référence | Les opérations suspectes et futures ne contaminent pas les habitudes de référence. |
| Quantile de validation fixé à 96 % avant le rejeu final | Désigne un budget indicatif d’alertes en validation, avec un effet possible des ex æquo. La règle ne consulte aucune étiquette. |
| Corrélation conservatrice par rareté, fenêtre et comptes distincts | Les ressemblances sur des bénéficiaires fréquents ne suffisent pas à produire une campagne. Une campagne répartie entre plusieurs signaux peut être manquée. |
| Rejeu enrichi sous forme de lot | SQLite rend le résultat auditable et le flux SSE historique conserve son contrat. |
| Dépendance scikit-learn `>=1.7,<2` | Isolation Forest est la méthode retenue au cadrage. Les résultats de référence sont rattachés à la version exécutée, 1.9.1. |
| Contrat additif `/shield/runs` | Préserve le rejeu SSE et la corrélation historiques. Le frontend obtient un export OpenAPI et des instantanés datés. |
| Deux familles synthétiques, bénéficiaire et appareil | La proximité temporelle et le score filtrent les rapprochements. Les sessions sont laissées à une évolution du générateur. |
| Durées déterministes et périmètre transactionnel critique | Surveillance 45 minutes, vérification 90 minutes au plus et suspension individuelle. Une demande durable est refusée dans le prototype. |
| Comparaison appariée sur trois graines | Même modèle, même politique transactionnelle, mêmes événements et réponses de vérification. L’ajout prospectif peut améliorer le résultat, ajouter de la friction ou rester sans bénéfice. |
| Persistance du lot et restitution historique par curseur temporel | Démonstration reproductible au prix d’une réévaluation par rejeu complet et d’un coût mémoire lié au volume du document. |
| Adaptateur Chat Completions interchangeable | Les appels structurés fonctionnent avec un fournisseur compatible et les secrets restent dans l’environnement. |
| Aucun pouvoir de suspension dans la voie agentique | La politique refuse les propositions critiques et le journal les restitue pour revue humaine. |
| Un rejeu agentique simultané et secours explicite | Les événements portent le mode d’exécution. Les preuves et décisions restent consultables après une interruption. |
| Première intervention critique interactive et pause de 60 secondes | Le SOC peut observer et valider une transaction en démonstration. L’échéance garantit la reprise du rejeu. |
| Jeton Bearer SOC et revérification obligatoire | Le secret authentifie le rôle local. L’accord ne remplace ni les preuves ni les critères de la politique. |
| Aucun fournisseur LLM imposé | La sonde permet de qualifier un modèle distant ou local configuré par l’équipe avant toute évaluation LLM. |
| Diagnostic contrefactuel A/B/C à seuils gelés | Sépare la limite de cinq actions, l’ordre de sélection, la délégation par outils et l’autorisation critique. L’autorisation partagée est réservée à l’évaluation hors API. |
