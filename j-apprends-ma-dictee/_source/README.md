# J’apprends les mots de ma dictée

Cette version de La Fabrique des Mots est publiée à l’adresse https://girianshiido.github.io/j-apprends-ma-dictee/.

Chaque pack est décrit dans `packs/`. Le champ `parts` contient les cartes syllabiques et les séparateurs, délimités par `|`. Le champ `ipa` donne un groupe de phonèmes par carte audible. Les espaces, apostrophes et traits d’union figurent déjà sur le plateau à l’étape des lettres. Le titre, les entrées et les familles de sons restent propres à chaque pack. Pour ajouter une dictée, déclare son fichier dans `src/packs.ts` et place ses dessins dans `public/illustrations/<id-du-pack>/`.

Le champ facultatif `voice` permet de donner à Piper un texte pour le mot entier (`word`) ou pour chaque syllabe audible (`syllables`). Une valeur `null` dans la liste conserve la transcription phonétique de la syllabe.

La publication contient les fichiers statiques à la racine du jeu et les sources dans `_source/`. Pour reconstruire depuis `_source/` :

```sh
mkdir -p public
cp -R ../audio ../illustrations public/
cp ../credits.html ../favicon.svg ../icon-192.png ../icon-512.png ../manifest.webmanifest public/
npm install
npm run typecheck
npm run build
```

Pour régénérer les voix, installer `piper-tts==1.4.1` et utiliser le modèle `fr_FR-siwis-medium` (le fichier `.onnx.json` accompagne le modèle) :

```sh
python scripts/generate-voices.py /chemin/fr_FR-siwis-medium.onnx
npm run build
```

La construction produit `dist/` et calcule la version du cache hors connexion à partir des fichiers livrés.
