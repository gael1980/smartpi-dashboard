# Build Home Assistant

La cible `npm run build` compile SmartPI Dashboard avec la configuration de production moderne de Home Assistant. Elle récupère Gulp, Rspack et leurs réglages depuis un checkout séparé.

1. Préparer un checkout séparé de `https://github.com/home-assistant/frontend` au commit `eb666715ed2f8990ec37d4ec89f70ab6010091a9`. Utiliser Node `24.23.0` et pnpm `12.26.0`, puis exécuter `pnpm install --frozen-lockfile` dans ce checkout.
2. Dans le dossier `frontend` de SmartPI Dashboard, exécuter `npm ci`, puis lancer `npm run build -- /chemin/vers/ha-frontend` avec la même version de Node.
3. La commande écrit le module et sa notice de licence dans `custom_components/smartpi_dashboard/frontend/`. Les tests navigateur utilisent le module généré et les fixtures synthétiques de `frontend/tests/`.

La cible conserve le contrôle de version et de somme SHA256 d’uPlot avant d’appliquer la correction existante. Elle produit un seul module JavaScript. Home Assistant initialise les polyfills propres à son application, et la cible du panneau désactive donc leur injection spécifique par Babel. Les transformations TypeScript, la minification des templates Lit et la minification JavaScript proviennent de la configuration officielle.

## Vérification du rendu avec le frontend officiel

Le runner Chrome accepte `SMARTPI_TEST_HA_FRONTEND=/chemin/vers/ha-frontend`.
Il vérifie le même commit que le build et compile en mémoire le composant
`ha-card`, la typographie, les dimensions et les couleurs globales du frontend
pour les pages synthétiques. Les thèmes des fixtures surchargent ces valeurs.
Sans cette variable, le runner teste aussi le démarrage avant enregistrement de
la carte. Aucun composant de test ne fait partie du module livré.
