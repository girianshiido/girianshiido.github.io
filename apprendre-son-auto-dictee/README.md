# Apprendre son auto-dictée

Jeu tactile et accessible en TypeScript, sans dépendances : lecture avec des enregistrements Piper en français, puzzle de tous les mots, saisie et correction intégrale. Les étoiles sont conservées sur l’appareil. Aucun texte saisi n’est envoyé à un serveur.

## Ajouter une dictée
Ajouter une entrée à la fin de `dictations.json`, avec un `id` unique, `title`, `label` et la liste `sentences`. Le sélecteur et les trois activités se mettent à jour automatiquement. La dernière entrée est sélectionnée au lancement du jeu.

## Développement
Node.js 24 ou ultérieur : `node build.mjs` génère `app.js` depuis `app.ts`. Servir ce dossier avec un serveur HTTP. Les fichiers statiques sont publiés directement par GitHub Pages. Aucune installation nécessaire.

Les apostrophes droites et courbes et les variations d’espacement sont acceptées ; accents, casse et ponctuation sont contrôlés.

`includeTitle: true` intègre le titre à la lecture, au puzzle et au champ dédié du mode écriture. Dans le puzzle, toucher un mot placé permet de le déplacer avec les flèches, de le retirer ou d’insérer le prochain mot après lui. La saisie est répartie entre le titre et les phrases.

Les illustrations originales ont été générées par IA : scène de vote en classe et vignette carnet/crayon à la gouache, palette lavande, abricot et sauge. L’illustration du Petit Prince et les autres images sont optimisées en WebP dans `assets/`. La lecture vocale est limitée au mode apprentissage, avec 850 ms de pause entre le titre et les phrases à débit normal et 1,2 s en mode « Doucement » ; les deux modes d’exercice ne comportent aucun bouton d’écoute.

## Application installable (PWA)
Installer depuis Safari sur iOS (Partager → Sur l’écran d’accueil) ou Chrome sur Android (Installer l’application). Le manifeste et les icônes ouvrent le jeu en fenêtre autonome. Le service worker, limité à ce dossier, conserve tous les fichiers pour un usage hors connexion après une première ouverture connectée. Les lectures Piper sont enregistrées et mises en cache avec le jeu.

À chaque publication modifiant des fichiers du jeu, incrémenter `CACHE` dans `sw.js` et ajouter au précache tout nouvel asset indispensable. Les fichiers du jeu sont chargés depuis la version installée. Le catalogue essaie d’abord le réseau, puis le cache hors connexion. `node build.mjs` compile aussi `pwa.ts`.

Le catalogue `dictations.json` est chargé sans cache HTTP. La liste est actualisée à l’ouverture, au retour au premier plan après une minute et au rétablissement de la connexion. Une actualisation conserve le texte saisi et le puzzle en cours ; les nouvelles entrées apparaissent dans le sélecteur. En cas de panne réseau, le service worker rend le catalogue téléchargé.


## Voix et mises à jour

Le mode « J’apprends » utilise des enregistrements **Piper SIWIS** à deux débits de synthèse, lent par défaut et normal. Les deux débits sont disponibles pour le texte entier, le titre et les phrases. Les mots et les lettres sont toujours lus au débit normal. Les exercices restent silencieux. Les clips MP3 sont regroupés en fichiers par dictée ; `assets/voix/index.json` référence leurs positions. Le service worker télécharge le catalogue audio et tous les fichiers associés pour l’usage hors connexion.

Après modification d’une dictée, installer `piper-tts==1.8.0` et FFmpeg, puis exécuter `python scripts/generate-voices.py /chemin/fr_FR-siwis-medium.onnx`. La [voix française SIWIS](https://huggingface.co/rhasspy/piper-voices/tree/main/fr/fr_FR/siwis/medium) provient du [corpus SIWIS](https://datashare.ed.ac.uk/handle/10283/2353) sous licence CC BY 4.0. Pour la présente publication, SHA-256 du modèle : `b1d946fd68d0347155fa59bce0a018924abbef3c1561181db45ca463d83963ef`.

Une nouvelle version est téléchargée en arrière-plan et attend que le joueur touche « Mise à jour disponible ». Le catalogue des dictées continue de se rafraîchir automatiquement. Le bouton « Installer » ouvre l’invite du navigateur quand elle est disponible. Sur Safari, il indique comment ajouter le jeu à l’écran d’accueil ou au Dock.
