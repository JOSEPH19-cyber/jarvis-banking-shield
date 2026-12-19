# Architecture

## Phase 1

`jarvis.simulator` génère les opérations depuis une graine et une horloge synthétique. `jarvis.store` enregistre la définition du scénario, ses comptes et ses transactions dans une seule transaction SQLite. Les clés étrangères associent chaque opération à un compte du même scénario. `jarvis.api` expose le contrôle de santé, la création idempotente de scénario, la lecture paginée et la diffusion SSE.

Un scénario est un ensemble immuable d’événements ordonnés par séquence. Chaque client de rejeu possède son propre curseur et son propre rythme. Le rejeu ne modifie aucun solde et ses opérations sont entièrement synthétiques. Le champ `amount_minor` représente un entier en unités monétaires mineures simulées.

## Phase 2

Le simulateur enrichi conserve cinq fenêtres synthétiques disjointes. Les identifiants de comptes restent les mêmes à l’intérieur d’un scénario pour représenter l’évolution temporelle de clients existants.

| Partition | Jours depuis le début | Usage |
|---|---|---|
| Référence | 0 à 89 | Profil individuel, profil de cohorte et rareté historique des bénéficiaires |
| Entraînement | 90 à 117 | Apprentissage non supervisé et distribution de rang des scores |
| Validation | 118 à 131 | Fixation du seuil à partir du quantile empirique prédéfini à 96 % |
| Démonstration | 132 à 138 | Analyse et persistance de transactions enrichies |
| Évaluation | 139 à 145 | Mesures hors API avec jointure tardive des étiquettes |

Les profils utilisent les 90 jours de référence. En dessous de 12 opérations, le détecteur emploie la cohorte, ou le profil global si la cohorte est indisponible. Il calcule cinq attributs observables. Ils couvrent l’écart robuste du logarithme du montant, la rareté relative du bénéficiaire, du canal et de la plage horaire, ainsi que l’écart entre le nombre d’opérations des 24 dernières heures et la fréquence quotidienne de référence. Les opérations de même horodatage n’entrent pas dans la fréquence les unes des autres. Pour les profils de cohorte, les bénéficiaires privés synthétiques sont regroupés dans une catégorie afin de ne pas traiter les identifiants personnels comme une catégorie commune.

Isolation Forest utilise 100 arbres et une graine explicite. Les valeurs d’explication sont des écarts comportementaux classés par une échelle fixe. Elles accompagnent le score et sa référence sans prétendre mesurer la contribution de chaque variable aux arbres.

Une campagne candidate se déclare lorsque trois comptes distincts présentent des anomalies vers le même bénéficiaire pendant une fenêtre de 40 minutes, si ce bénéficiaire représente au plus 0,5 % de l’historique. Le moteur enregistre la première confirmation et les événements qui l’ont déclenchée. Une fenêtre suivante recouvrante peut compléter la chronologie. L’indice de confiance opérationnelle augmente avec le nombre de comptes et est plafonné à 0,95. La sortie distingue les anomalies non corrélées, les anomalies avec un bénéficiaire fréquent, les événements rattachés à une campagne candidate et les opérations sous le seuil.

Les trois tables `analysis_runs`, `detections` et `campaigns` s’ajoutent au démarrage sans modifier les données de phase 1. Le lot est atomique et son identifiant inclut les paramètres et la version du modèle. Les relations exportées contiennent les références de compte, événement, bénéficiaire et horodatage. La chronologie des campagnes représente la vue après la fin du lot. L’évaluation se déroule hors API, et les étiquettes ne figurent ni dans les entrées du détecteur ni dans SQLite.

## Phase 3

Une variante du simulateur ajoute des identifiants synthétiques d’appareils, des associations observables avant la campagne et différentes tentatives tardives. Les deux bras d’évaluation partagent les observations, le détecteur et les réponses préétablies du simulateur de vérification. L’API de phase 2 conserve son propre scénario et son protocole.

La boucle parcourt les événements dans l’ordre de rejeu. Elle ouvre une campagne quand un bénéficiaire rare relie au moins trois comptes suspects en 40 minutes et qu’un appareil rare relie au moins deux des mêmes comptes. Elle enregistre l’instant et les preuves du rapprochement. NetworkX construit le sous-graphe à la demande à partir des événements disponibles à l’instant demandé. Les arêtes d’observation ont une provenance et une preuve, tandis que les arêtes de corrélation apparaissent au moment de la confirmation.

Pour un compte et une famille de signal, le poids est le maximum des liens directs disponibles, calculé comme pertinence × rareté × décroissance exponentielle. Les pertinences sont 0,65 pour le bénéficiaire et 0,85 pour l’appareil. La rareté décroît linéairement jusqu’à zéro à 0,5 % de fréquence historique. La décroissance utilise une constante de 48 heures. L’indice combiné vaut la confiance de campagne multipliée par `1 − produit(1 − poids_famille)`. Comme la fenêtre temporelle filtre déjà la corrélation, elle ne compte pas comme une troisième famille indépendante.

Le moteur classe l’exposition en modérée dès 0,23 et en élevée dès 0,58 avec deux familles. Il plafonne l’intervention préventive à la vérification supplémentaire. Une intervention critique exige une transaction courante, une anomalie d’au moins 0,995, le contexte de campagne dans les deux heures et une preuve indépendante d’un autre compte partageant l’appareil et le bénéficiaire. La simulation fixe la portée et la durée, rejette les propositions hors politique et déduplique les décisions. La surveillance expire après 45 minutes, la vérification après 90 minutes au plus, ou plus tôt après une vérification réussie. La suspension porte sur une transaction unique et prend effet à son horodatage.

Les rejeux complets sont persistés comme documents immuables dans `shield_runs`. L’état historique s’obtient par filtrage temporel. Le journal conserve les événements distincts d’application, de retrait, d’expiration et de refus. Les interfaces internes `Policies.request`, `Policies.expire`, `Policies.end` et l’API de lecture des décisions/résultats préparent la réévaluation de phase 4. Les autorisations sont actuellement des rôles internes au simulateur et l’API ne permet pas d’approuver une restriction durable.

## Phase 4

Un seul JARVIS conduit le rejeu. À la confirmation d’une campagne, il reçoit un instantané des observations et dispose des outils profil, campagne, graphe, exposition et proposition. Le fournisseur sélectionne ses outils via Chat Completions. Le secours déterministe utilise les mêmes interfaces. Les deux passent par des paramètres stricts, les comptes admissibles et le moteur de politiques. Cinq propositions par campagne et dix échanges modèle bornent le cycle. La phase 4.1 limite également le fournisseur à douze requêtes par rejeu, avec un délai réseau de quinze secondes, un plafond de 1 024 jetons de sortie par requête et un contrôle de taille du contexte.

La voie agentique refuse les suspensions automatiques et consigne les demandes critiques pour revue humaine. Le rejeu autonome autorise seulement les protections temporaires justifiées. Le suivi de la vérification est déterministe et retire une protection après réussite. Un rejeu arrêté continue de consigner les expirations. Les faits des rapports sont extraits du journal et séparés des hypothèses et recommandations.

SQLite conserve l’état d’exécution et les événements ordonnés. Le flux SSE relit cette même mémoire. Au redémarrage, un rejeu interrompu est marqué en échec et son journal reste accessible. Le lancement local utilise un seul worker et un seul rejeu simultané.

La phase 4.1 propose une pause interactive au premier seuil critique pendant un maximum de 60 secondes murales. SQLite garde l’état de la demande, le verdict SOC et ses preuves. Le rôle SOC local est authentifié par un secret Bearer. Avant d’appliquer un verdict positif, une transaction SQLite sérialise le contrôle d’arrêt, d’échéance et d’état, puis la politique revérifie les preuves transactionnelles. Les demandes en attente sont invalidées au redémarrage. Le rejeu reprend après refus, expiration ou exécution simulée.

Le système contrôle l’éligibilité critique avant de consommer la pause SOC. Les rapports relient les résultats aux identifiants des décisions appliquées ou aux transactions arbitrées. Deux campagnes qui touchent un même compte ne récupèrent pas les résultats l’une de l’autre par simple égalité de compte.

## Phases ultérieures validées au cadrage

Un agent unique associera des preuves aux plans qu’il soumettra au moteur déterministe de politiques. Un adaptateur de modèle configurable permettra l’exécution locale ou distante. Les résultats d’intervention et de vérification alimenteront la mémoire de l’agent.

Le tableau de bord placera le Predictive Shield au centre et présentera observations, analyses, appels d’outils, décisions, justifications et interventions. L’origine agentique ou déterministe d’une décision sera explicite. L’évaluateur A/B disposera seul des étiquettes de référence et les seuils seront fixés avant l’évaluation finale.

Les adaptateurs transactionnels, SOC et notifications restent des hypothèses d’intégration avec une banque. Les possibilités d’intégration Rawbank, le calendrier, le barème et les ressources restent à confirmer.
