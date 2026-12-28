# SmartPI Dashboard

Panneau de supervision SmartPI dans la barre latérale de Home Assistant. Il permet de suivre la température, la commande et l’apprentissage de chaque thermostat, puis d’inspecter les diagnostics publiés.

[English guide](README.en.md) · [Dernière release et ZIP d’installation](https://github.com/gael1980/smartpi-dashboard/releases/latest) · [Historique](CHANGELOG.md)

## Compatibilité

- Home Assistant **2026.11.0 ou ultérieur** et un compte administrateur pour ouvrir le panneau.
- SmartPI **1.1 et 1.0.x**, ainsi que les versions antérieures qui publient le schéma Diagnostics v2 avec les blocs `live` et `history`.
- Français et anglais selon la langue du profil Home Assistant. Les autres langues utilisent l’interface anglaise avec le format régional du profil.
- Recorder est facultatif. Si son historique est absent ou inaccessible, le panneau propose les observations de la session en cours.

Avec SmartPI 1.0, le panneau présente la consigne publiée, la température anticipée, les termes P/I, le feedforward extérieur, la réponse de l’émetteur et la calibration par impulsions selon les champs disponibles. Les détails de consigne filtrée, FF2/FF3 et Thermal Twin restent accessibles sur les publications antérieures qui les contiennent.

Avec SmartPI 1.1, l’aperçu affiche l’étape, la progression, l’activité et l’attente publiées par SmartPI. Les mesures A/B restent dans les détails de l’apprentissage.

## Les vues

| Vue | Ce qu’on peut y lire |
| --- | --- |
| **Toutes les pièces** | Température, consigne SmartPI, écart signé, commande appliquée, phase ou motif et âge de la publication. Les graphiques de la dernière heure de session partagent une échelle par unité. |
| **Supervision** | Température, consigne, écart et commande. La frise suit les états publiés et permet d’inspecter une publication. Le volet **Bande morte** indique son état et affiche les seuils de la bande proche en chauffe lorsqu’ils sont publiés dans la même observation. |
| **Régulation en direct** | Synoptique, chaîne de commande, contributions PI et feedforward. La comparaison de la demande et de la sortie utilise la fenêtre historique sélectionnée. La commande s’exprime en pourcentage. |
| **Santé du modèle** | Coefficients A/B, délais de réponse et confiance selon les diagnostics. Le modèle de pièce expérimental est comparé à la référence « température inchangée » à 1 h, 2 h, 6 h et 12 h, avec le nombre de vérifications publié. |
| **Apprentissage** | Mesures A et B retenues et capacité publiée, généralement 31 par coefficient. Les dates sous les barres décrivent les changements de compteur observés en session. Le nombre de périodes calmes et la dernière période apparaissent si SmartPI les publie. |

Le sélecteur dans l’en-tête permet de changer de pièce sans remonter la page. Sur grand écran, la synthèse utilise les valeurs d’une même publication SmartPI. La consigne active du thermostat reste visible dans le trajet thermique.

Dans **Supervision**, choisissez l’une des huit tranches pour filtrer la répartition des écarts. La disponibilité compare les couples valides aux publications reçues. Le nuage température extérieure / commande permet d’inspecter chaque point affiché. Les deux valeurs viennent de la même publication. Une fenêtre traversant une migration distingue les deux références de consigne.

## Sources des données

Le Dashboard utilise les diagnostics SmartPI publiés par Home Assistant. `attributes.live` contient l’état actuel et `attributes.history` fournit les champs archivés via la commande officielle Recorder. Les observations de session restent séparées de Recorder. Les pointillés signalent des publications Recorder espacées de plus de 10 et jusqu’à 30 minutes. Le volet **Qualité des données** dénombre les valeurs absentes par série et permet de zoomer sur le plus long intervalle.

**Le Dashboard ne lit ni ne modifie les fichiers internes de `.storage`.** La plage exacte des mesures B retenues et la liste complète des périodes calmes nécessiteraient leur publication par SmartPI.

Les changements de température et de preset nécessitent un clic sur **Appliquer** et ciblent le seul thermostat lié au diagnostic. La régulation et la calibration restent gérées par SmartPI. Les plannings restent gérés par Home Assistant ou par votre planificateur.

[Sources, compatibilité et limites des graphiques](VISUAL_DIAGNOSTICS.md) · [Méthodes de mesure](docs/MEASUREMENT_METHODS.md)

## Aperçu

Les captures de versions antérieures ci-dessous utilisent des données synthétiques.

![Cartes des thermostats et commandes appliquées](docs/images/thermostats.png)

[Cartes sur mobile](docs/images/thermostats-mobile.png) · [Supervision](docs/images/supervision.png) · [Schéma de régulation](docs/images/regulation-boucle.png)

## Installation

[![Ouvrir le dépôt dans le Marketplace](https://my.home-assistant.io/badges/marketplace_repository.svg)](https://my.home-assistant.io/redirect/marketplace_repository/?owner=gael1980&repository=smartpi-dashboard&category=integration)

Ajoutez `gael1980/smartpi-dashboard` comme dépôt personnalisé de type **Intégration** dans **Paramètres → Marketplace**, puis téléchargez-le. Les mises à jour publiées sont détectées périodiquement.

Pour une **installation manuelle**, téléchargez `smartpi_dashboard.zip` depuis la [dernière release](https://github.com/gael1980/smartpi-dashboard/releases/latest) et extrayez le dossier `smartpi_dashboard` dans `config/custom_components/`.

Redémarrez Home Assistant après l’installation ou la mise à jour. Pour la première installation, ajoutez **SmartPI Dashboard** dans **Paramètres → Appareils et services → Ajouter une intégration**, puis ouvrez le panneau dans la barre latérale. Une sauvegarde de Home Assistant est recommandée avant la mise à jour.

## Développement

```bash
npm --prefix frontend ci
npm --prefix frontend run typecheck
npm --prefix frontend test
npm --prefix frontend run build -- /chemin/vers/ha-frontend
python3 -m unittest discover -s tests -v
```

Le [build frontend](frontend/HA-BUILD.md) utilise les outils Home Assistant épinglés et Node.js 24.23.0. Le bundle généré et les fichiers Python doivent venir de la même version. Les tests de cycle de vie nécessitent Home Assistant dans un environnement Python isolé. La CI teste aussi les interactions dans Chrome avec des données synthétiques et vérifie que le bundle correspond aux sources.

[Protocole de validation](AUDIT.md) · [Licence MIT](LICENSE) · [Notices des bibliothèques embarquées](custom_components/smartpi_dashboard/frontend/THIRD_PARTY_NOTICES.md)
