# MonCaddie — carnet de golf hors ligne (version web pour iPad)

MonCaddie est une application de golf qui fonctionne **sans réseau** sur le parcours :
distances GPS au green, saisie des coups en quelques touchers, carte de score, statistiques,
strokes gained, calcul de l'index WHS, dispersion par club, conseil de club et suivi de progression.

C'est la version web (PWA) de l'app Android MonCaddie : mêmes calculs, mêmes écrans, et
**le même fichier de sauvegarde**, qui passe de l'une à l'autre.

## Installer sur l'iPad

1. Ouvre l'adresse de l'app dans **Safari** (pas Chrome : sur iPad, seule Safari sait installer une app web).
2. Touche le bouton **Partager** (carré avec une flèche vers le haut).
3. Choisis **« Sur l'écran d'accueil »**, puis **Ajouter**.
4. Ouvre MonCaddie depuis son icône verte : elle s'affiche en plein écran et marche hors ligne.
5. Au premier usage du GPS, accepte l'accès à la position. Si tu as refusé :
   Réglages de l'iPad → Confidentialité et sécurité → Service de localisation → Sites web Safari → « Lorsque l'app est active ».

## Utilisation

1. **Mon sac** : vérifie tes clubs et leur distance théorique (un sac de 11 clubs est créé au départ).
2. **Parcours** : importe ton golf depuis OpenStreetMap (avec Internet, chez toi), ou crée-le et
   enregistre les positions du départ et du green sur place. Saisis le SSS et le slope du départ.
3. **Nouvelle partie** : choisis le parcours, le nombre de trous, la saisie (chaque coup ou score seul),
   les partenaires éventuels.
4. Sur chaque trou : **COUP 1** au départ, puis à chaque balle **COUP n** (l'app mesure la distance du
   coup précédent avec le GPS), puis **SUR LE GREEN** et le nombre de putts.
5. **CARTE** affiche la carte de score ; **Terminer la partie** l'ajoute aux statistiques et à l'index.

## Sauvegarde : important sur iPad

Les données restent **dans Safari, sur cet iPad**. Rien n'est envoyé sur Internet. Mais si tu effaces
les données de Safari, ou si l'iPad manque de place, elles peuvent disparaître.
Fais régulièrement **Réglages et sauvegarde → Exporter toutes les données** et range le fichier dans
Fichiers ou iCloud Drive. L'accueil te le rappelle toutes les deux semaines.
Ce fichier s'importe aussi dans l'app Android MonCaddie (et inversement).

## Limites connues

- **iPad Wi-Fi sans puce cellulaire** : il n'a pas de vrai GPS. Sur un parcours sans Wi-Fi, la position
  est imprécise ou absente. Un iPad « Wi-Fi + Cellular » (ou un iPhone) a un vrai GPS.
- Safari peut couper le GPS quand l'écran s'éteint : l'app garde l'écran allumé pendant la partie
  quand l'iPad le permet.
- L'import OpenStreetMap dépend de ce que les bénévoles ont dessiné : vérifie pars et handicaps.
- L'index calculé est une estimation personnelle ; seul celui de ta fédération fait foi.

## Pour le développeur

Aucune installation ni compilation : ce sont des fichiers HTML, CSS et JavaScript servis tels quels.

- Essayer sur l'ordinateur : `node tools/serve.mjs` puis ouvrir http://localhost:8080
- Tests (Node 20 ou plus) : `npm test`
- Publication : GitHub Pages, branche `main`, dossier racine.
- **À chaque modification**, augmenter `VERSION` dans `sw.js` (par ex. `moncaddie-v2`) et ajouter
  tout nouveau fichier à la liste `FILES` (un test le vérifie). Sinon les iPad gardent l'ancienne
  version. Après publication, l'app affiche « Mise à jour installée — Recharger ».

Organisation du code :

- `js/domain/` — calculs (score, WHS, statistiques, strokes gained, dispersion, conseil, OpenStreetMap, CSV)
- `js/data/` — stockage (IndexedDB), sauvegarde, déroulé d'une partie, analyses
- `js/services/` — GPS, fichiers, accès à OpenStreetMap
- `js/ui/` — écrans et composants
- `tests/` — mêmes cas de test que l'app Android
