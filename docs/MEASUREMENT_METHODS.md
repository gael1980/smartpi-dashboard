# Lecture des observations — 0.7

Ces vues décrivent des publications. Elles ne règlent pas le PI et ne constituent
ni une mesure d’énergie ni une validation scientifique de chaque pièce.

## Valeurs et provenance

Le badge distingue source indisponible, champ absent, horodatage non vérifiable,
publication récente et publication de plus de 10 minutes. Une date future de plus
de 60 secondes est refusée. Zéro reste valide. Le panneau recalcule la fraîcheur
visuelle toutes les 30 secondes, sans lecture réseau ni abonnement supplémentaire.
La consigne normale vient du climate lié explicitement ; la filtrée et les
commandes viennent du diagnostic SmartPI. Leurs dates peuvent différer.

Recorder et session restent deux sources distinctes. Les compteurs de qualité
portent sur les publications présentes dans la fenêtre et les champs disponibles
à chaque publication. Ils ne représentent pas une couverture en temps : la
cadence peut être irrégulière et un état stable peut ne pas être republié.

## Relecture historique

La sélection est une publication précise de la source et de la fenêtre actives.
Le curseur de relecture parcourt ces publications, sans interpolation temporelle.
Le schéma historique est nommé et daté, distinct de l’onglet de régulation en
direct. Il utilise seulement les champs `history` et `live` archivés ; il n’a pas
de liaison climate permettant une commande. Une route ou un motif absent reste
inconnu. Aucun drapeau actuel de fiabilité ne valide les valeurs passées.

L’unité n’existe pas dans le contrat historique v2 standard utilisé ici. La
session conserve dorénavant l’unité observée et le contexte de liaison/mode. Sans
unité enregistrée, les valeurs sont libellées « unité source » ; l’unité actuelle
n’est pas appliquée rétrospectivement. Aucune conversion historique n’est devinée.

## Comparaison des pièces

Fenêtre commune : dernière heure de **session**. Pour chaque groupe d’unité
explicitement enregistrée (°C ou °F), les tracés partagent l’axe temporel, l’échelle
symétrique des écarts et l’échelle de commande 0–100 %. L’écart est
`consigne SmartPI − température intérieure` d’une même publication, avec la référence filtrée avant 1.0. Les séries
n’ont pas de classement : usage, température extérieure et dynamique des pièces
diffèrent. Aucune commande n’est assimilée à de la chaleur réellement délivrée.

Le premier instantané de session, dont l’heure est celle de l’observation, ne
constitue pas une publication datée pour cette comparaison. Une unité absente,
un état indisponible, une paire manquante/invalide, un changement de contexte ou
une interruption > 10 minutes coupe les segments. Jusqu’à 600 derniers points
par segment sont dessinés ; les tables montrent au plus 60 dernières publications.
Les segments relient des publications, sans affirmer une mesure intermédiaire.

## Distribution et tranches de disponibilité

La fenêtre active est découpée en huit durées égales (3 h pour une fenêtre de 24 h).
Chaque tranche inclut son début et exclut sa fin, sauf la dernière qui inclut la borne finale.
Une tranche sans publication affiche un tiret. Le premier point de session peut dater une
observation. Les heures suivent le navigateur. Les effectifs comparent les couples
valides aux publications reçues, quelle que soit leur cadence.

Les sept barres comptent séparément les écarts nuls et, de chaque côté, les amplitudes
dans ]0, 0,1], ]0,1, 0,2] et au-delà, en unité source. Les bornes décimales tolèrent
une erreur numérique de 10⁻¹². Ces seuils d’affichage ne décrivent aucune bande morte.
La hauteur maximale suit le plus grand effectif de la sélection. La table précise les
intervalles. Une sélection ne change ni les médianes de la fenêtre ni le nuage extérieur.

Le nuage extérieur rapproche des valeurs publiées simultanément. Il ne corrige ni
les variations de consigne, ni le mode, ni les apports externes. Il ne permet pas
de déduire une courbe de chauffe ou une consommation.

## Fondements et limites

Ces choix d’affichage sont des applications de principes, pas une réplication
des études ni une validation utilisateur du panneau :

- Cleveland & McGill (1984), *Graphical Perception*, [DOI](https://doi.org/10.1080/01621459.1984.10478080) : fondement expérimental de la lecture graphique. Les axes communs sont ici un choix de conception à tester.
- Bacher & Madsen (2011), *Identifying suitable models for the heat dynamics of buildings*, [DOI](https://doi.org/10.1016/j.enbuild.2011.02.005) : confronter modèle physique, information disponible et validation statistique ; l’étude ne valide pas SmartPI.
- Gneiting & Raftery (2007), *Strictly Proper Scoring Rules, Prediction, and Estimation*, [DOI](https://doi.org/10.1198/016214506000001437) : évaluation des distributions et intervalles prédictifs. Cela ne justifie pas un intervalle ou un score lorsque les prévisions comparables manquent.

Les contrôles automatisés utilisent des fixtures synthétiques. Ils vérifient
les calculs descriptifs, refus, bornes, séparation des contextes et interactions,
sans certifier précision physique, confort ni accessibilité générale.
