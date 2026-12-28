# Visual diagnostics 0.7


## Supervision · chronologie et vue par pièce

La frise utilise les états publiés dans la source et la fenêtre actuelles.
Les publications successives de même état sont reliées au plus sur dix
minutes avec le même contexte. Un changement, une valeur absente et un
changement de contexte coupent le segment. Les points isolés restent visibles.
Le détail de la frise permet d’inspecter les publications d’origine.

Le tableau Toutes les pièces montre les températures, consignes SmartPI,
écarts signés, commandes, phases et motifs disponibles ainsi que l’âge des
publications. Les mini-graphes utilisent la dernière heure de session et
partagent des axes par unité. La consigne filtrée s’applique aux publications
antérieures à 1.0.

## Santé du modèle · qualité du modèle de pièce

La vue affiche les RMSE glissantes du modèle expérimental et de la référence
température inchangée, ainsi que les nombres de vérifications à 1 h, 2 h,
6 h et 12 h. Ce sont les résultats du direct publiés par SmartPI 1.0.1.
L’évaluation du modèle emploie la commande appliquée et la température
extérieure mesurée. Les erreurs absentes ne sont pas assimilées à zéro.
Voir le [calcul de SmartPI](https://github.com/KipK/vtherm_smartpi/blob/1.0.1/custom_components/vtherm_smartpi/smartpi/room_model/scoring.py).

## Apprentissage · diagnostics publiés

| Affichage | Source et périmètre |
| --- | --- |
| Barres A et B | Compteurs de mesures retenues et capacité publiés par SmartPI. |
| Changements de compteur A et B | Variations observées au cours de la session. Cette plage décrit les observations du Dashboard. |
| Périodes calmes détectées | Instantané de `live.room_model.quiet_periods` lorsqu’il est publié. Nombre de périodes, dernière période et motif optionnel. |

Les diagnostics ne publient actuellement pas la plage exacte de toutes
les mesures B retenues ni la liste des périodes calmes TAR.
Le Dashboard n’ouvre aucun fichier interne de Home Assistant.

## Supervision · Bande morte

Depuis SmartPI 0.6.7, `control.in_deadband` donne l’état à tracer en
paliers, avec des trous lors des états absents et des chemins directs.
L’écart brut est la consigne moins la température intérieure, calculé sur
une même publication à partir de 1.0, et issu de l’erreur publiée orientée
par le mode sur les versions antérieures. L’écart filtré de la bande proche
est affiché quand le mode de l’observation est connu. Les seuils de bande
proche représentent l’entrée en chauffe, avec seuil positif sous la consigne
et négatif au-dessus, quand le mode et une constante de temps fiable sont
publiés dans la même observation.

| Signal | SmartPI 0.6.7 et 1.0.0 | SmartPI 1.0.1 |
| --- | --- | --- |
| Bande morte numérique | Seuils d’entrée et de sortie absents du schéma 2 | Idem |
| État de la bande morte et de la bande proche | Direct, historique si le direct a été archivé | Idem |
| Contribution proportionnelle en bande morte | Diagnostic selon les champs publiés | Option et mode proportionnel affichés s’ils sont publiés |

Recorder peut montrer l’écart sans disposer des états internes ni des seuils.
Le bouton d’observation en session ouvre les données capturées pendant que
le Dashboard est ouvert, sans reporter l’instantané sur les publications
passées. Voir le [code de la bande morte de SmartPI 1.0.1](https://github.com/KipK/vtherm_smartpi/blob/1.0.1/custom_components/vtherm_smartpi/smartpi/deadband.py).

## SmartPI 1.1.0

| Vue / donnée | Publication SmartPI 1.1 | Repli sur les anciens diagnostics v2 |
| --- | --- | --- |
| Aperçu de l’apprentissage | Dans `live.summary`, `step`, `step_progress_percent`, `activity` et `waiting_for`. La progression est celle de l’étape publiée. Une valeur nulle laisse la barre masquée. Les barres A/B dans les détails représentent les mesures conservées. | Étape, compteurs et situation issus de `live.learning` selon les champs disponibles. |
| Situation d’apprentissage | `live.learning.block_reason` peut signaler une chauffe indisponible ou l’attente du premier échantillon d’eau. Le libellé décrit la situation publiée, car ces codes ne signifient pas une pause complète. `live.learning.start.stage_limit` indique l’arrêt des impulsions après trois jours sans mesure conservée. | Le motif publié reste lisible. Le détail de limite d’impulsions apparaît quand le champ est présent. |
| Vanne | `live.valve.opening_remap_compensated` est un booléen facultatif. Le panneau affiche Oui ou Non lorsqu’il est publié. | Pas de détail de compensation à partir d’un champ absent. |
| Santé du modèle et historique | Confiance depuis `live.model`, séries depuis `history.model`, `tau_min` sous réserve de `tau_reliable`. Le modèle de pièce dépend de sa propre publication. Pendant la coupure de protection, la consigne affichée est celle publiée dans `temperature.setpoint` pour ce calcul. | Le décodage reste propre à chaque point Recorder. La synthèse du direct ne remplit aucune donnée historique. |

[Contrat de diagnostic SmartPI 1.1.0](https://github.com/KipK/vtherm_smartpi/blob/1.1.0/documentation/fr/diagnostics.md) ·
[Publication SmartPI 1.1.0](https://github.com/KipK/vtherm_smartpi/releases/tag/1.1.0).

## SmartPI 1.0.0 et publications antérieures

[L’inventaire par champ](docs/SMARTPI_FIELD_COMPATIBILITY.md) indique ce qui est
publié au direct et dans Recorder pour les deux releases.

La version SmartPI et le numéro de schéma évoluent indépendamment. SmartPI 0.6.7
et 1.0.0 publient tous deux le schéma 2. Le panneau reconnaît les champs propres
à 1.0 sur chaque publication, notamment `temperature.setpoint` et `temperature.anticipated` quand
sa valeur est nulle. Chaque série conserve les lacunes de sa propre source.

| Vue / donnée | SmartPI antérieur à 1.0 (schéma 2) | SmartPI 1.0.0 |
| --- | --- | --- |
| Température et consigne | `temperature.indoor`, `setpoint.filtered_setpoint` | `temperature.indoor`, `temperature.setpoint` et `temperature.anticipated`. Les deux références de consigne gardent des courbes distinctes dans une fenêtre mixte. |
| Écart descriptif | Consigne filtrée − mesure intérieure | Consigne publiée − mesure intérieure. Le bandeau indique la consigne puis l’écart signé, calculé sur un seul échantillon. Les segments se coupent à la migration et le résumé refuse de mélanger les deux références. |
| PI | `analysis.control.error_p` et `temperature.error` | P utilise l’erreur sur la température anticipée, I l’erreur brute. Les deux erreurs sont signées par le mode de régulation. Les contributions `power.p_percent` et `power.i_percent` sont des valeurs publiées en % de commande. `analysis.control.deadband_integral_percent` est une vitesse relative. |
| Voie directe | Hystérésis et ancienne calibration | `control.mode` signale l’hystérésis ou la coupure de chauffe. `control.phase=Calibration` identifie une impulsion de calibration. `learning.start.pulse` distingue une impulsion d’apprentissage de la régulation PI entre impulsions. |
| Feedforward | FF structurel, correction lente FF2 et correction prédictive FF3 selon publication | Le FF de maintien utilise le rapport signé B/A et la différence entre consigne et température extérieure mémorisée par SmartPI, avec borne et montée progressive de la contribution. En cas de perte de mesure, SmartPI peut garder la dernière valeur reçue. Le panneau affiche `power.ff_percent`, la température extérieure publiée et `analysis.feedforward.reason`. Une courbe de chauffe sans sonde d’eau désactive le FF extérieur pendant la chauffe. |
| Modèle A/B (1R1C) | `model.a` et `model.b`, modèle thermique du premier ordre | Conservé pour le PI et le feedforward. Le modèle de réponse de l’émetteur complète ce modèle. `room_model` désigne un autre modèle, expérimental, pour observer la pièce. |
| Champs retirés | Trajectoire, FF2/FF3, Twin et ETA, ancienne calibration et autocalibration | Les vues du direct 1.0 masquent ces champs. Une ancienne publication qui possède ces champs peut toujours être inspectée. |
| Modèle de réponse | Temps morts par mode avec drapeaux de fiabilité | `model.dead_time_s`, `model.response_time_constant_s`, `model.response_source` et `model.response_confidence` du mode publié. Le temps mort effectif est celui publié. `model.tau_min` reste soumis à `model.tau_reliable`. |
| Apprentissage et calibration | Compteurs et motifs du direct selon disponibilité | `learning.start`, `learning.block_reason` et `calibration` du direct. Recorder reçoit notamment les étapes et motifs d’apprentissage et l’état de calibration, sans les compteurs d’impulsions. |
| Chauffage à eau et modèle de pièce | — | `water` et `room_model`. Les erreurs de prévision du modèle de pièce décrivent son suivi expérimental. Le modèle de pièce sert à l’observation. |

Les états et valeurs du direct viennent de `live`. Pour une publication
historique, le panneau utilise son `history` et son éventuel `live` archivé.
La confiance et la liaison du thermostat actuel ne sont jamais reportées sur un
point du passé. Les sections suivantes décrivent les vues introduites sur les
versions antérieures.

[Publication SmartPI 1.0.0](https://github.com/KipK/vtherm_smartpi/releases/tag/1.0.0) ·
[Diagnostic direct 1.0.0](https://github.com/KipK/vtherm_smartpi/blob/1.0.0/custom_components/vtherm_smartpi/smartpi/diagnostics.py) ·
[Historique 1.0.0](https://github.com/KipK/vtherm_smartpi/blob/1.0.0/custom_components/vtherm_smartpi/smartpi/diagnostic_history.py) ·
[Historique 0.6.7](https://github.com/KipK/vtherm_smartpi/blob/0.6.7/custom_components/vtherm_smartpi/smartpi/diagnostic_history.py) ·
[Feedforward 1.0.0](https://github.com/KipK/vtherm_smartpi/blob/1.0.0/custom_components/vtherm_smartpi/smartpi/feedforward.py) ·
[Code de régulation 1.0.0](https://github.com/KipK/vtherm_smartpi/blob/1.0.0/custom_components/vtherm_smartpi/algo.py) ·
[Modèles thermiques RC, Bacher et Madsen (2011)](https://orbit.dtu.dk/en/publications/identifying-suitable-models-for-the-heat-dynamics-of-buildings/).

## Simplification locale — 16 novembre 2026

L’observatoire personnel, souvenirs/favoris, essais, reçus et carnet Twin sont supprimés avec leurs historiques, API, Store et collecte de fond. Les bilans d’épisodes et pistes de suspensions issus de ce carnet sont également retirés. Aucun fichier de Home Assistant n’est effacé par cette modification locale.

| Vue / donnée | Source vérifiée | Convention |
| --- | --- | --- |
| Courbes et relecture | `history` archivé par Recorder : température intérieure/consigne filtrée, quatre commandes, A/B, Kp/Ki et intégrale | Requêtes officielles bornées à 48 h ; session séparée, aucune interpolation. |
| Inspecteur historique et schéma | `archivedDiagnostic` projette les champs `history` de la même publication, avec repli sur son `live` archivé uniquement si le champ est absent | Projection commune de l’inspecteur et du schéma historique. Null explicite et zéro conservés ; aucune fiabilité ou liaison actuelle héritée. |
| Détail non archivé | Motifs, état intégral, Twin, fiabilité | Afficher « Non archivé » ; ne pas substituer une ancienne valeur au direct. |

Contrat vérifié dans [diagnostic_history.py](https://github.com/KipK/vtherm_smartpi/blob/master/custom_components/vtherm_smartpi/smartpi/diagnostic_history.py), blob `d4126ad965fa8a73e7e9cef01adce45c6caddfbb`. Le capteur standard déclare `_unrecorded_attributes = {"live"}` ([sensor.py](https://github.com/KipK/vtherm_smartpi/blob/master/custom_components/vtherm_smartpi/sensor.py), blob `d72860d516cfa38ffa385fefae566088758e090d`). Recorder ne peut restituer un champ exclu par l’intégration ou une donnée purgée. Les états et motifs actuels restent fournis par les diagnostics et le climate lié.

## Explications SmartPI ajoutées après l’audit

| Affichage | Champs source | Refus et limites |
| --- | --- | --- |
| Pourquoi ce maintien ? | `temperature.integral_{hold_source,hold_mode,guard_source}`, `feedforward.fftrim.{observation_mode,last_reject_reason,last_update_reason,transfer}` | Motifs exacts, codes inconnus conservés, aucune cause dérivée du seul écart de température. |
| Dernière transaction FF2 | `feedforward.fftrim.last_transaction` : date, motif, qualité, montants demandés/mémorisés/transférables/appliqués, delta net | Ratios ×100 en points de commande, jamais watts. Date propre, pas celle du capteur ; aucune conclusion de saut nul si delta absent. |
| Gains et mémoire du PI | `history.control.{kp,ki}`, `history.temperature.integral_error` | Trois échelles séparées ; archives seules, pas de contribution I reconstruite. Courbes créées uniquement quand le volet est ouvert. |
| Attentes d’apprentissage | `learning.last_reason`, `analysis.learning.{ff_warmup_ok_count,ff_warmup_cycles,response_lag}` | Compteurs, seuil et motifs publiés, aucun délai de fin extrapolé. τ affiché seulement si `model.tau_reliable=true`. |

Les publications indisponibles ne réexposent pas d’anciens motifs. Fraîcheur et
dates futures non vérifiables sont signalées ; les valeurs nulles et les
résultats numériques non finis sont indisponibles. Les codes connus sont
confrontés aux modules SmartPI du SHA cité ci-dessus ; les codes futurs restent
neutres et visibles. Aucun appel réseau ni service ajouté par ces explications.

## Trois vues historiques descriptives (0.3.2)

Ces vues utilisent exclusivement la fenêtre et la source Recorder ou session
sélectionnées. Le bandeau de période est aussi présent dans Régulation ; il
ne transforme pas le schéma du régulateur courant en historique.

| Vue | Champs de la même publication | Lecture et exclusions |
| --- | --- | --- |
| Supervision · nuage écart / commande | Consigne de la génération du point moins `history.temperature.indoor`, puis `history.power.applied_percent` | Consigne filtrée avant 1.0, publiée ensuite. En présence de deux références valides, le nuage demande un zoom. La série temporelle les sépare. |
| Supervision · répartition et disponibilité | `history.temperature.indoor` et `history.temperature.setpoint` ou `history.setpoint.filtered_setpoint` | Tous les couples valides de la fenêtre, sans réduction à 600 points. Statuts inconnus, inactifs, indisponibles et couples incomplets exclus des barres. Les publications reçues restent au dénominateur. Pas de distribution commune entre contextes, unités ou générations incompatibles. |
| Supervision · température extérieure / commande | `history.temperature.outdoor` et `history.power.applied_percent` | Même publication, deux valeurs finies, commande entre 0 et 100 % inclus. Aucune substitution du direct, aucune régression. La mesure extérieure peut avoir été mémorisée par SmartPI. Les modes et consignes peuvent varier. |
| Synthèse sur grand écran | `live.temperature.indoor`, consigne SmartPI du même diagnostic, `live.power.applied_percent`, `live.summary.step` ou `live.learning.stage` | Valeurs actuelles distinctes de la sélection historique et de la consigne active du thermostat. |
| Régulation : demande et sortie | `history.power.command_percent`, `history.power.applied_percent` | La demande reste non écrêtée ; sortie valide entre 0 et 100 %. Les deux courbes sont absentes si le couple est incomplet. La zone entre elles n’est ni une énergie perdue ni une cause d’écart ; les escaliers ne sont pas des mesures intermédiaires. |
| Santé du modèle : parcours A/B | `history.model.a`, `history.model.b` | Couples publiés simultanément, dans l’ordre des publications. Les répétitions consécutives sont regroupées avec leurs dates et effectifs ; elles ne deviennent pas un compteur de mises à jour acceptées. La confiance actuelle ne qualifie pas rétroactivement ces points. |

Les courbes temporelles et la zone demande/sortie sont coupées aux données
manquantes ou indisponibles, aux changements d’unité ou de contexte et entre
publications espacées de plus de 10 min. Sur les courbes numériques Recorder,
un trait en pointillés peut relier deux publications adjacentes et valides
espacées de plus de 10 min et de 30 min au plus. Les courbes en escalier
relient uniquement deux valeurs identiques. Les pointillés n’ajoutent aucun
échantillon, n’étendent aucune zone colorée et ne comptent pas dans les mesures.
La session, la chronologie des états et le parcours A/B gardent leur seuil de
10 min. Pour les vues XY, au-delà de 600 points, le nuage conserve
600 publications réparties dans la fenêtre, extrémités comprises ; le parcours
garde les 600 derniers couples distincts. Effectifs, réduction et dates sont
affichés. Les tables paginées et la sélection clavier portent sur ces points
affichés. Zoomer permet d’examiner une période plus courte ; cliquer ou sélectionner
un point du nuage ouvre l’inspection de sa publication dans Supervision.

« Qualité des données » compte les valeurs absentes par série dans la source et
la fenêtre affichées. Les séries propres à une génération comptent uniquement
les publications de cette génération. Un bouton cadre les deux dates du plus
long intervalle entre valeurs disponibles de même contexte. Le résumé de l’écart
date le premier et le dernier couple valide, sans convertir cet intervalle en
durée de confort. Les RMSE du modèle de pièce et leurs effectifs par horizon
viennent du dernier instantané SmartPI. Le diagnostic ne date pas les
comparaisons conservées et le zoom Recorder ne recalcule pas ces scores.

Les axes indiquent l’unité archivée ou « unité source » quand elle manque.
Une fenêtre avec plusieurs unités incompatibles ne fournit aucun axe commun.
A utilise l’unité source/min/u et B min⁻¹. Ces couples n’établissent ni identifiabilité, ni convergence,
ni causalité. Il n’y a pas de nouvelle estimation ou de score de performance.

Matrice confrontée à `diagnostics.py` SmartPI au SHA
[`7da7dd7143b7ab0413b4aa54003362727b777c29`](https://github.com/KipK/vtherm_smartpi/blob/7da7dd7143b7ab0413b4aa54003362727b777c29/custom_components/vtherm_smartpi/smartpi/diagnostics.py) :
les pourcentages viennent respectivement de `u_cmd` et `u_applied`, et les
coefficients historiques sont des valeurs publiées arrondies. La revue de
portée ECC retient [Bacher & Madsen (2011)](https://doi.org/10.1016/j.enbuild.2011.02.005)
et [Guo et al. (2020, prépublication)](https://arxiv.org/abs/2001.09141)
pour les limites de modélisation thermique et de validation. Elle ne constitue
pas une validation scientifique de ces graphes ni de leur utilisabilité.

## Bande de commande au-dessus de la règle (0.3.2, 12 novembre 2026)

La longueur totale de la flèche reprend `live.power.applied_percent` : 0–100 %
sur une piste de largeur fixe. Le sens vient du mode climate actif (heat vers
les températures hautes, cool vers les basses). À zéro, la valeur reste écrite
sans flèche ; hors plage, non numérique ou indisponible ne devient jamais zéro.
Un mode non directionnel présente une barre neutre. Il s’agit d’un pourcentage
de commande, sans unité de puissance ni preuve de chaleur délivrée.

Le chevron bleu de retour est indépendant : gauche en heat au-dessus de la
consigne, droite en cool au-dessous. Son texte dit « retour visé » ; aucune
commande de refroidissement ou variation mesurée n’en est déduite. Le repère
« À la consigne affichée » compare mesure et cible arrondies au dixième affiché,
sans utiliser ni inventer une tolérance Twin. Les aperçus ne changent pas la
référence : elle reste la consigne active, distincte de la consigne filtrée.

Les deux indications demandent une liaison unique et disponible et une
publication valide de moins de 10 min, au plus 60 s dans le futur et au moins
aussi récente que le dernier changement de mode climate (`last_changed`). Une
mise à jour d’attributs (`last_updated`, action HVAC, motifs, etc.) ne suffit pas
à invalider une commande récente. Si `last_changed` est absent, repli prudent sur
`last_updated` ; s’il est invalide, les indications restent indisponibles. L’écart
compare la mesure reçue à la consigne brute actuellement active, même après une
modification de cette consigne ; ce n’est pas une prévision. L’ETA conserve son
contrôle strict sur `last_updated`. Le timer local existant retire une valeur
périmée. Mesure, unité ou cible manquante : écart indisponible ; le pourcentage
peut rester visible si lui seul est exploitable. Aucun abonnement ou appel
réseau supplémentaire ; les gardes ETA et les commandes explicites ne changent pas.

Champ confronté au builder `_build_power` du diagnostic SmartPI au commit
[`7da7dd7143b7ab0413b4aa54003362727b777c29`](https://github.com/KipK/vtherm_smartpi/blob/7da7dd7143b7ab0413b4aa54003362727b777c29/custom_components/vtherm_smartpi/smartpi/diagnostics.py) :
`applied_percent` provient de `algo.u_applied`, séparé de `u_cmd` et `u_limited`.
Cette lecture ciblée ne remplace pas les revues antérieures des autres champs.

## Trajet thermique (0.2.8)

À la demande explicite du 11 novembre 2026, le panneau ajoute une exception
de commande limitée à la température et au preset, via les services climate
officiels. Toute sélection reste locale jusqu’à **Appliquer**. Aucune commande de thermostat
n’est déclenchée par le chargement, la navigation ou la réception d’un état.
Les plannings, modes HVAC, coefficients, calibration et réglages SmartPI ne
sont pas modifiés par cette interface.

| Élément | Source et règle |
| --- | --- |
| Mesure actuelle | `live.temperature.indoor` ; valeur numérique finie de la publication disponible. Le handler transmet les températures natives du thermostat à SmartPI, sans conversion supplémentaire. |
| Consigne active | Attribut `temperature` du climate explicitement lié par `specific_states.regulation_diagnostics`. Cette consigne utilisateur est distincte de la consigne filtrée du régulateur. |
| Consigne filtrée | `live.setpoint.filtered_setpoint`, affichée séparément si différente ; jamais utilisée comme valeur à envoyer au thermostat. |
| Presets | Liste `preset_modes` du climate ; températures `preset_temperatures.<preset>[_cool][_away]_temp`, selon mode actif et absence publiés. Les presets dynamiques ou sans température publiée restent sélectionnables sans position thermique inventée. |
| Commande | `services/climate.ts` valide à nouveau liaison, disponibilité, verrouillage, capacités, bornes, pas et contexte avant `climate.set_temperature` ou `climate.set_preset_mode`. Aucune autre action. Le succès d’envoi ne remplace pas un retour d’état HA. |
| Chauffe de maintien · FF prépondérant | Lecture descriptive de `live.power.{ff,pi,command,applied,hold}_percent` : FF positif, PI nul ou négatif, somme cohérente avec la commande (tolérance de 0,2 point pour les arrondis), commande/appliquée positives et hold nul. Seulement mode heat lié, publication récente selon les gardes de commande, phase Stable / mode smartpi, calibration Idle, hors bande morte, sans trajectoire ni boost, consigne filtrée égale à la consigne climate active et mesure au moins à cette consigne. Donnée absente ou contradictoire : aucun encart. Le texte explique le rôle du FF et du PI ; il ne déduit aucune tendance réelle, puissance mesurée, qualité du modèle ou prévision de maintien. |
| ETA | `live.analysis.twin.eta_s` et `eta_reason` ; `twin_status=ok`, `twin_model_reliable=true`, `twin_warming_up=false` et `model.tau_reliable=true` obligatoires. Un délai positif fini avec motif `ok`, au plus 48 h, ou zéro avec `already_reached`. Sinon aucun délai numérique n’est affiché ; le trajet présente un motif bref. |
| Fraîcheur ETA | Publication horodatée, postérieure ou égale à l’état climate courant, datant de moins de 10 min (borne conservatrice de présentation, pas un seuil validé expérimentalement). Un timer local retire l’ETA périmé sans requête réseau. Après envoi ou changement de contexte, attendre une nouvelle publication. |
| Projection Twin près de la commande | `live.analysis.twin.{twin_T_hat,twin_T_pred}` ; publication récente selon les gardes de commande, mode heat/cool lié, unité connue, status ok, modèle fiable et warmup explicitement terminé. Valeurs du même pas de calcul ; aucun horizon publié, aucune pente ni température future à délai choisi déduite. Flèche pointillée schématique, distincte du pourcentage de commande. Absence, aperçu ou attente après changement : projection masquée avec motif. Les équilibres ne sont pas utilisés dans ce repère. |
| Motif ETA | Le délai garde toutes ses gardes de fraîcheur et fiabilité. `unreachable` décrit le scénario ETA upstream : en chauffe il utilise la commande maximale, y compris au-dessus de la consigne. Ce motif ne prouve pas une impossibilité physique de maintenir la consigne. Le motif affiché ne fabrique aucun délai et reste séparé des sorties du pas Twin. |
| Aperçu | Température ou preset candidat en pointillé ; la consigne active reste visible. Aucun ETA de la consigne active n’est réutilisé pour le candidat. |

L’ETA upstream est `eta_best_case` : à commande maximale en chauffe, dans les
hypothèses constantes de son modèle, avec temps mort fiable s’il est disponible.
Il ne prédit pas la trajectoire réelle du PI, du scheduler ou des limites de
puissance. Pas d’intervalle de confiance fabriqué, de compteur décrémenté, de
calcul à partir de τ, ni de barre de progression temporelle. L’échelle du trajet
est une échelle de température ; les symboles diffèrent en forme et les valeurs
textuelles restent accessibles. Un modèle déclaré fiable ne certifie ni la
justesse physique des paramètres ni la précision des délais réels.

Sources confrontées sur le commit SmartPI
[`f7ee1cbb744abd89133ddbd33983fcf3695faa55`](https://github.com/KipK/vtherm_smartpi/tree/f7ee1cbb744abd89133ddbd33983fcf3695faa55) :
[`diagnostics.py`, `_build_analysis_twin`](https://github.com/KipK/vtherm_smartpi/blob/f7ee1cbb744abd89133ddbd33983fcf3695faa55/custom_components/vtherm_smartpi/smartpi/diagnostics.py),
[`thermal_twin_1r1c.py`, `update_with_eta` et `eta_best_case`](https://github.com/KipK/vtherm_smartpi/blob/f7ee1cbb744abd89133ddbd33983fcf3695faa55/custom_components/vtherm_smartpi/smartpi/thermal_twin_1r1c.py),
[`handler.py`, `refresh`](https://github.com/KipK/vtherm_smartpi/blob/f7ee1cbb744abd89133ddbd33983fcf3695faa55/custom_components/vtherm_smartpi/handler.py).

La nouvelle vue utilise l’unité native publiée par le thermostat ou la
configuration HA. Les graphiques et fiches historiques existants sont encore
conçus pour une installation en °C ; leur généralisation aux °F reste à faire
avant d’annoncer cette compatibilité pour tout le panneau.

## Régulation en direct (0.2.4)

Le bandeau lit quatre valeurs dans la même publication `attributes.live`.
Le chemin PI relie la demande aux limites puis à la sortie. En hystérésis
ou en calibration, le chemin direct relie la décision à la sortie et la
demande PI est masquée. Si la voie est inconnue, les valeurs disponibles
restent visibles sans flèche de commande. Le schéma complet reste accessible.

| Élément | Champ et règle |
| --- | --- |
| Température et consigne | `temperature.indoor` et `setpoint.filtered_setpoint`, consigne de la voie P |
| Demande et sortie | `power.command_percent` et `power.applied_percent`, pourcentages de commande |
| Temporisation | `analysis.control.forced_by_timing`, booléen publié. Absent reste indisponible. |
| Saturation PI | `control.saturation_state`, libellé pour `SAT_HI` et `SAT_LO` |
| Cycle engagé et candidat | `power.current_cycle_percent` et `power.next_cycle_percent`, signaux distincts dans la fiche sortie |

Le motif utilise les champs publiés. La différence entre demande et sortie ne
sert pas à attribuer une cause. Le schéma ne relie pas la consigne filtrée à
la décision directe. La chaîne détaillée précise les espaces de commande
lorsqu’une courbe de vanne est active.

« Voir dans Supervision » utilise l’horodatage normalisé et recherche une
publication dans la source et la fenêtre actives. Une première observation de
session ne peut pas correspondre. Si le point manque, Supervision ouvre
l’instantané courant et affiche un message. La recherche ne lance aucune
lecture supplémentaire et ne sélectionne pas le point le plus proche.

## Supervision et inspection d’une publication

La vue d’accueil réunit un synoptique compact, trois tendances et un inspecteur.
Sur écran étroit, les tendances passent en premier. Un événement du journal,
un clic sur un graphe ou le bouton de date dans une table sélectionne un point
existant. Les trois graphes marquent la même date. Le curseur de survol reste
disponible pour parcourir les courbes sans déplacer la sélection.
Les boutons PI et Anticipation ouvrent leur détail et réaffichent leur
série de commande si elle était masquée. Modèle thermique ouvre les
estimations A/B et l’équilibre Twin sous ses conditions de fiabilité.

La sélection est liée au thermostat, à la source et à l’horodatage. L’inspecteur
affiche les valeurs de ce point et identifie Recorder ou Session. La première
observation de session est signalée comme telle. Une lacune explicite reste
inspectable sans inventer de valeur et le zéro reste visible. La mise en évidence
de la voie s’appuie sur les champs internes du point sélectionné. Avec le
Recorder standard, le synoptique reste neutre quand ces champs sont absents.
Revenir au direct retire le repère et affiche l’instantané courant.

Les métriques intégrées, les comparaisons de réglages et le banc de simulation
demandent leur propre contrat de données et leur validation expérimentale.

## Lecture des écarts (0.7.0)

La vue Supervision résume les publications de sa fenêtre et de sa source actives.
Un couple valide contient `history.temperature.indoor` et
la consigne de la même publication, numériques et finies. L’écart signé vaut
consigne moins température intérieure. Avant 1.0, la référence est la consigne
filtrée. Depuis 1.0, elle vient de `history.temperature.setpoint`.
La médiane signée et la médiane absolue décrivent respectivement le centre et
la taille de l’écart parmi les observations. Pour un effectif pair, le calcul
prend le milieu des deux valeurs centrales. Deux couples sont requis pour le
résumé. Le compte total inclut les publications incomplètes. L’intervalle
maximal est mesuré entre deux couples valides consécutifs dans la fenêtre.

Le calcul attribue le même poids à chaque publication. Son objet est la
distribution empirique des points visibles, dont la densité peut varier
avec le signal. Cette distinction est motivée par le problème général
d’observation irrégulière décrit par [Lin, Scharfstein et Rosenheck (2004)](https://doi.org/10.1111/j.1467-9868.2004.b5543.x).
Une évaluation du confort, de l’énergie ou de la réponse à un changement
de consigne demande des données et un protocole adaptés. Le cadre
[BOPTEST de Blum et al. (2021)](https://bies.lbl.gov/publications/building-optimization-testing)
illustre ces exigences en simulation. La vue Régulation en direct présente
l’instantané indépendamment des contrôles temporels.

## Architecture et données

L'intégration Python conserve sa configuration unique et son panneau administrateur.
Le frontend utilise Lit/TypeScript avec cinq composants : `VisualDiagnostics`
(vues, fenêtre, état de chargement), `TimeChart` (uPlot), `ControlDiagram` (SVG et
alternative mobile), `CommandChain`, et le panneau principal qui conserve les
résumés et les diagnostics techniques 0.1.

- `services/history.ts` : seule capacité réseau, lecture officielle authentifiée
  `history/history_during_period` via la session `hass.callWS`. Aucun jeton,
  endpoint externe ou commande d'écriture. Fenêtre maximale de 48 h, quatre
  tranches séquentielles de 12 h, une seule entité sélectionnée.
- `utils/timeseries.ts` : validation du schéma, timestamps, trous, événements et
  classe `SessionHistory` bornée (48 h, 12 000 publications par capteur). Pas de
  stockage persistant, minuterie de collecte ou abonnement ajouté à HA.
- `utils/control.ts` : classe `ControlPresentation`, lecture des chemins publiés
  pour le schéma et les barres ; aucun contrôleur ni estimateur réimplémenté.
- Une génération de requête évite d'afficher la réponse d'un ancien thermostat.
  Un retrait annule les tranches suivantes et ignore la réponse en vol. La
  commande WS en cours n'est pas annulable ; ses résultats ne sont pas réinjectés.
- uPlot et ResizeObserver sont détruits au retrait et à la recréation du graphe.
  Les boucles de redimensionnement/zoom sont évitées par comparaison des bornes.

### Choix des graphiques

uPlot **1.6.32** (MIT) utilise Canvas, dispose de curseurs synchronisés, de zoom
horizontal et de légendes interactives. Il est adapté à des milliers de points
avec moins de dépendances et un bundle plus petit qu'ECharts ou Plotly ; Chart.js
est polyvalent mais nécessite plus de personnalisation/plugins pour les courbes
synchronisées. Le bundle reste autonome, y compris les styles uPlot dans le
Shadow DOM. Les notices MIT et BSD de Lit accompagnent le JavaScript.
L'ancien `smartpi-dash` est GPL-3.0 : seuls ses concepts ont été étudiés, aucun
code, transformation ou SVG n'est repris. Les fichiers historiques étudiés sont
`templates/dashboard.html`, les trois diagrammes statiques, `transforms.py` et
`REPORT_model_health_graphs.md` (référence `797d2b656031775e27031e29468a564c6a840e1e`).
Les seuils de détection et attributs hérités de cette application ne sont pas repris.

## Validation du Recorder réel

Le 6 novembre 2026, lecture via la session authentifiée du navigateur HA,
**sans installation du nouveau bundle**. API de HA Core 2026.11.0 : réponse
compressée `{entity_id: [{s, a, lu}]}`, `lu` en secondes Unix, attributs dans `a`.
La requête utilise attributs complets et changements non limités aux états
significatifs : `minimal_response=false`, `no_attributes=false`,
`significant_changes_only=false`. Le produit utilise
`include_start_time_state=false` pour éviter de créer des publications aux
frontières des tranches ; aucune interpolation de points n'est ajoutée.

La vérification sur 48 h a confirmé la présence des huit chemins. Des états
sans attributs ou sans schéma existent et deviennent des trous. Aucun `live`
n'était enregistré dans les réponses examinées. Ce contrôle de transport ne
valide pas les estimations du modèle.

## Contrat des courbes et interprétation

| Vue | Source exacte | Unité / règle |
| --- | --- | --- |
| Température | `history.temperature.indoor` | °C, mesure publiée |
| Consigne | `history.setpoint.filtered_setpoint` | °C, consigne de la voie P, pas nécessairement consigne brute utilisateur |
| Écart filtré | consigne filtrée − température, **dans le même état** | °C ; pas l'erreur signée brute de I et pas une bande de confort |
| Appliquée / demandée / PI / FF | `history.power.{applied,command,pi,ff}_percent` | %, jamais des watts ; échelle étendue si nécessaire, y compris valeurs négatives |
| Modèle A | `history.model.a` | °C/min/u, estimation apprise |
| Modèle B | `history.model.b` | min⁻¹, estimation apprise |

Fenêtres 1, 3, 6, 12, 24 et 48 h ; glisser pour zoomer, boutons tactiles/clavier
pour zoom et déplacement, retour à la fenêtre initiale, légende cliquable,
curseurs temporels synchronisés. Les tableaux accessibles exposent les 200
dernières publications, sans limiter les courbes. Dates en heure du navigateur
(les données utilisent des timestamps UTC ; passage heure d'été/hiver testé).

Les valeurs absentes, non finies ou issues d'un schéma autre que 2 sont nulles,
jamais zéro. `unknown`/`unavailable` interrompent les lignes. Les publications
sont irrégulières : une longue période sans nouvelle publication ne suffit pas
à établir une panne (SmartPI supprime les publications identiques). Les segments
entre points sont une représentation visuelle, pas des mesures supplémentaires.
Aucune zone de bande morte n'est tracée : ses limites exactes historiques ne
font pas partie du contrat stable. La confiance live n'est pas appliquée
rétroactivement aux courbes A/B.

## Schéma fidèle aux branches SmartPI

Sources vérifiées dans `KipK/vtherm_smartpi` au commit
[`7272c25766d848ab637977ed9f8ac6957c597686`](https://github.com/KipK/vtherm_smartpi/tree/7272c25766d848ab637977ed9f8ac6957c597686) :

- `algo.py`, `_manage_setpoint` : façonnage en Stable seulement ; P utilise la
  consigne filtrée ; I utilise la consigne brute. Les erreurs sont signées selon
  le mode HVAC. Le schéma regroupe P/I mais explicite ces deux voies dans le détail.
- `smartpi/feedforward.py`, `compute_ff` et `algo.py`, `_apply_gains_and_ff` :
  FF final = clamp(FF1 + FF2, 0, 1) ; candidat FF effectif = clamp(FF final + FF3,
  0, 1). **En bande morte, le FF runtime est FF final, sans FF3**. La valeur
  réellement retenue est publiée dans `power.ff_percent`.
- `smartpi/controller.py`, `compute_pwm` : commande = clamp(PI + FF runtime, 0, 1).
  Hold est un état de maintien, pas une contribution supplémentaire à additionner.
  Les protections de l'intégrale et le gel sont décrits par leurs motifs publiés.
- `algo.py`, `calculate` : gouvernance/gains/FF et PI précèdent les limitations
  douces (pente/maximum), puis les contraintes de timing. La courbe de vanne peut
  changer l'espace de commande. Le contrôle présente des candidats et des cycles
  engagés : les barres ne sont pas un bilan additif ou énergétique.
- La calibration et l'hystérésis retournent **avant** la voie PI/FF et les
  limitations de cette voie. Le schéma dessine leur chemin direct vers la sortie
  et atténue les blocs contournés. Il ne relie pas PI + FF à une sortie bang-bang.
- En l'absence de régime vérifiable, l'interface dit « Chemin non vérifié ».
  Le schéma est logique : il ne prétend pas reconstruire toutes les priorités
  externes VTherm/HA ni observer directement le système physique.

Chaque bloc affiche son statut et ses valeurs, reçoit le focus clavier et ouvre
une fiche qui relie le principe de régulation, les signaux publiés et leur
motif. L’heure affichée est celle de la mise à jour du capteur, pas une
mesure du moment où l’algorithme a pris une décision. Le mode expert expose
les chemins `attributes.live` et les conditions de fiabilité. Sur mobile les mêmes blocs/détails deviennent des
boutons lisibles ; aucun flux animé permanent. La chaîne U affiche les données
publiées, avec conversion explicite ratio FF ×100, sans calculer de prétendues
pertes entre espaces non comparables. Les valeurs signées restent visibles.

**Cette correspondance est vérifiée pour ces sources, pas garantie pour toutes
les futures versions de SmartPI.** Toute évolution des branches ou du contrat
doit entraîner une nouvelle revue de cette matrice et des tests. Le numéro de
schéma seul ne prouve pas une identité algorithmique entre versions.

### Fiches de boucle (0.2.1)

| Fonction | Signaux supplémentaires | Lecture correcte |
| --- | --- | --- |
| Suivi et PI | `analysis.control.error_p`, `temperature.error`, `temperature.integral_error`, `control.{kp,ki,ti_min}`, `analysis.governance.kp_source` | Erreur P et erreur brute I distinctes ; l’état de l’intégrale n’est pas sa contribution isolée à la commande. |
| Anticipation | `analysis.feedforward.u_ff_effective`, `control.in_deadband`, `feedforward.fftrim` | Le candidat avec FF3 et la sortie FF retenue restent séparés. Les corrections internes sont des ratios ; l’anticipation retenue est publiée en %. |
| Contraintes | `analysis.control.{forced_by_timing,aw_du}`, `temperature.integral_guard_source`, `power.{current_cycle_percent,next_cycle_percent,linear_current_cycle_percent,linear_next_cycle_percent}` | Contraintes déclarées, pas de causalité déduite d’une différence. Commande, cycle engagé et espace linéaire identifiés séparément. |
| Modèle | `model.{b,tau_min,deadtime_heat_s,deadtime_cool_s}`, `learning`, `governance`, `analysis.twin` | Masquage de τ et des temps morts selon leurs drapeaux ; Twin après warm-up et avec fiabilité affirmée, équilibre derrière son propre drapeau. |

Le chemin actif et les contraintes sont mis au premier plan, avec des détails
à la demande, d’après les principes de conception de [Vicente et Rasmussen
(1992)](https://backend.orbit.dtu.dk/ws/files/158017888/SMC.PDF).
La séparation de la demande, de la commande et de l’état de l’intégrale suit
la distinction étudiée par [Åström et Rundqwist (1989)](https://cse.lab.imtlucca.it/~bemporad/teaching/controllodigitale/pdf/Astrom-ACC89.pdf).
La littérature motive la représentation ; les champs viennent du
[schéma de diagnostics SmartPI](https://github.com/KipK/vtherm_smartpi/blob/master/custom_components/vtherm_smartpi/smartpi/diagnostics.py).
Aucun gain, terme PI ou signal historique n’est reconstruit par les fiches.

## Santé du modèle et Twin

A/B : courbes séparées, aucune réidentification, lissage ou référence inventée.
Temps morts et τ : instantanés avec indicateurs affirmatifs de fiabilité. Twin :
températures estimée/prédite, innovation, RMSE et perturbation affichées seulement
avec modèle fiable et warmup explicitement terminé. Équilibre et atteignabilité
exigent en plus `twin_T_steady_reliable=true`. Une fiabilité déclarée n'est pas une
validation physique indépendante. Aucun graphique Twin n'est produit : les huit
séries standard ne le contiennent pas, et la session n'est pas fusionnée à Recorder.

## Événements et repli

Le journal compare les publications : consigne **filtrée**, phase/état du capteur,
et seulement si live est disponible, saturation, FF3, temps mort, apprentissage,
gouvernance et autocalibration. Il indique une transition observée, sans prétendre
connaître l'instant interne exact ou la cause d'une variation de consigne.
Aucun seuil arbitraire de changement de consigne, pas de comparaison à travers
une valeur manquante. Les 60 dernières variations de la fenêtre sont affichées.

En cas de refus, réponse vide ou absence d'API, le repli porte explicitement
« Historique de session ». Le premier point est horodaté à l'observation dans la
session, pas au démarrage supposé du capteur. Les points suivants proviennent des
changements de `last_updated`, sans cadence promise, polling, debug ou écriture.
La case « Session uniquement » permet de choisir cette source ; elle n'est jamais
fusionnée silencieusement avec les données Recorder. Une nouvelle période ne
fabrique pas le passé. Au retrait du panneau la mémoire de session est libérée.

## Tests reproductibles et limites

```sh
cd frontend
npm ci
npm run typecheck
npm test
npm run build -- /chemin/vers/ha-frontend
cd ..
python3 -m unittest discover -s tests -v
```

Voir [la préparation du build Home Assistant](frontend/HA-BUILD.md).
Les tests HA nécessitent Python 3.14 et `homeassistant==2026.11.0` dans un
environnement isolé. Sans HA, ils sont explicitement ignorés. Les tests navigateur
utilisent exclusivement `frontend/tests/visual-browser.html`, des séries
synthétiques, et Chrome isolé démarré avec un port de débogage local 9224 ; servir
la racine du dépôt sur 127.0.0.1:8765 puis lancer
`node frontend/tests/browser-runner.mjs`. Voir le workflow pour les commandes.
Le runner vérifie les trois vues mobile, zoom, légende, synchronisation, échelle
signée, gaps, modèle, schéma, clavier, navigation, permissions, repli et nettoyage.
Ses captures restent des données synthétiques.

L'environnement local a validé le transport Recorder réel et les composants sur
fixtures. **Le nouveau panneau n'a pas été installé ni injecté dans le HA principal.**
Un test d'installation complet, l'exhaustivité de l'accessibilité avec lecteur
d'écran et la compatibilité avec d'autres versions de SmartPI/HA restent à faire.
Aucun thermostat, consigne, coefficient, calibration, Recorder ou configuration HA
n'est modifié. Aucun déploiement ni redémarrage autorisé par cette livraison.

### Résultats locaux avant publication

- TypeScript et build : réussis ; bundle autonome d'environ 131 Kio.
- Tests Node : **20 réussites, zéro échec/skip**.
- Tests unittest avec HA 2026.11.0/Python 3.14.10 : **6 réussites, zéro échec/skip**.
- Runner Chrome isolé : 5 760 publications synthétiques, 3 courbes initiales,
  zoom/déplacement, légende, curseurs synchronisés, amplitudes hors 0–100 %, trous,
  événements, 8 blocs SVG, activation clavier et provenance, changement de régime,
  navigation, 2 courbes modèle, masquage Twin, trois vues mobile à 390 px,
  refus/absence Recorder, réactivité et nettoyage : tous vérifiés, **zéro écriture**.
- Thèmes : rendu clair 1440×1000 et sombre 390×844 revus ; axes repeints lors
  du changement de thème et dates espacées pour rester lisibles.
- `npm audit` : zéro vulnérabilité connue à la vérification.
- Validation des preuves de rendu par la skill frontend-design-direction et
  `git diff --check` réussis. Captures synthétiques conservées hors dépôt.

Les résultats des GitHub Actions après publication seront reportés dans la PR ;
ces résultats locaux ne sont pas présentés comme une CI déjà exécutée.

### Revue ECC complémentaire

Les perspectives code/erreurs, tests/simplification et contrats/types/accessibilité
ont été relues avec les skills ECC disponibles. Trois constats confirmés ont été
corrigés :

1. La session suit maintenant les nouvelles publications dans la fenêtre visible.
   Un zoom/déplacement suspend ce suivi ; la réinitialisation ou la case de suivi
   permet de revenir au présent. Le test vérifie les points réellement affichés.
2. Le filtrage est mémorisé et uPlot n'est plus recréé sur une mise à jour HA sans
   impact sur les séries. Le test vérifie l'identité des instances après la
   modification d'une entité étrangère.
3. Des boutons natifs exposent les séries avec `aria-pressed`, en complément de la
   légende uPlot. Activation par Entrée et persistance sont testées dans Chrome.

Les callbacks de zoom ne publient pas de changement de fenêtre pendant
l'initialisation ni depuis une instance obsolète. Le premier run Linux de la PR
avait bloqué lors de l'initialisation navigateur ; la correction garde le test
actif. Les tests déterministes utilisent UTC/en-US dans leur navigateur isolé.
Les résultats de la nouvelle CI sont suivis dans la PR, sans effacer ce premier échec.
Les skills utiles sont déjà installées dans l'environnement Codex/ECC et sont
référencées dans AGENTS.md ; aucune copie externe supplémentaire n'est ajoutée.

## Apprentissage

L’onglet réutilise la fenêtre et la source actives. Il superpose les repères A/B
à la température intérieure et à la consigne filtrée. Une hausse des compteurs
`live.learning.accepted_updates_a/b` indique des mises à jour acceptées entre
deux publications. Le Recorder standard conserve les valeurs A/B sans les compteurs. Les lettres
sont donc absentes lorsque les compteurs manquent. Les repères portent l’heure de publication
ou d’observation, avec un détail textuel sous le graphe.

Les lignes ↑ et ↓ montrent les changements d’estimation fiable ou les
transitions observées vers `detected` dans `live.analysis.deadtime`. Les valeurs
`live.model.deadtime_{heat,cool}_s` sont des médianes, filtrées par les drapeaux
de la même publication. Les bornes physiques des épisodes ne sont pas
publiées. Les temps morts actuels sont indiqués séparément de l’historique.

La 0.2.6 réserve les lettres aux hausses de compteurs. Leur détail donne
l’intervalle entre publications. Les aplats orange et bleu indiquent
respectivement une hausse et une baisse de température entre deux mesures
disponibles. Le graphe de commande appliquée partage la même plage temporelle.

La 0.2.7 affiche en permanence les deux compteurs de mesures conservées
`learning.emea_samples_a/b`, les paliers initiaux publiés et l’objectif
`learning.history_target`. Les barres décrivent la collecte, avec la confiance
du modèle affichée séparément. Les temps morts, dernières issues et motifs sont
ceux de la publication courante. Pendant le bootstrap, les hausses de mesures
collectées peuvent produire des repères A/B distinctement libellés. Si les
compteurs historiques existent, un graphe de collecte partage la plage active.

### Présentation locale : cartes, légendes et surveillance

- Les cartes lisent la consigne normale (`climate.attributes.temperature`) et le
  preset publié sur le thermostat explicitement et uniquement lié au diagnostic,
  via `ThermalJourney`. La consigne filtrée reste `live.setpoint.filtered_setpoint`.
  Le contour et le texte indiquent le preset ; l’arrêt HVAC prend priorité. Un
  preset inconnu garde son libellé, sans couleur déduite de la température.
- Le remplissage vertical depuis le bas représente `live.power.applied_percent`,
  commande et non watts, avec les gardes de fraîcheur et de contexte de
  `ThermalJourney.appliedEffort`. Zéro reste valide ; une valeur absente ou
  ancienne ne produit aucun remplissage. La sélection a un repère indépendant.
- Les légendes utilisent une publication commune et datée : la dernière dans la
  fenêtre par défaut, ou celle inspectée au curseur/toucher/clavier. Quitter le
  graphe conserve cette publication. Une valeur manquante à cet instant est
  explicitement absente ; aucune recherche par série ni interpolation ne comble
  les trous. Recorder et session restent distincts.
- Seul `live.learning.stage=monitoring`, hors bootstrap, compacte les détails
  de collecte dans un volet et supprime les deux barres. Les compteurs, fiabilité,
  délais et motifs restent consultables. `learning`, `bootstrap`, `degraded` et
  un état inconnu restent développés, même avec des compteurs remplis à 100 %.
  La collecte initiale achevée ne signifie pas un apprentissage définitivement
  arrêté ni une validation scientifique. Source vérifiée :
  [diagnostics.py, _build_ab_learning_stage et _build_learning](https://github.com/KipK/vtherm_smartpi/blob/master/custom_components/vtherm_smartpi/smartpi/diagnostics.py).

### Contrat descriptif 0.4

Voir [MEASUREMENT_METHODS.md](docs/MEASUREMENT_METHODS.md) pour les formules,
la référence de consigne, la couverture, les exclusions et les publications primaires.

| Vue | Source et unité | Garde |
|---|---|---|
| Qualité | Horodatage propre à la source, zéro conservé | 10 min, futur >60 s non vérifiable ; aucune requête réseau supplémentaire |
| Relecture | Une publication Recorder ou session ; `history` et `live` archivés seuls | Aucune confiance ou liaison climate actuelle ; unité absente explicitement inconnue |
| Comparaison pièces | Dernière heure de session, unité et contexte capturés à réception | Groupes °C/°F séparés ; premier instantané exclu ; manques, contexte et gaps >10 min coupent |
