# J’apprends la conjugaison

Jeu de conjugaison des verbes du premier groupe au présent de l’indicatif et au futur simple. Chaque partie propose dix phrases et fait travailler les six personnes grammaticales. Chaque joueur a son propre profil, ses scores et ses étoiles. Les étoiles s’obtiennent en réussissant chaque niveau avec 10/10 et sont communes aux modes avec et sans aide.
Le script `scripts/construire-niveaux.py` produit le recueil de base `niveaux.json`. Le script `scripts/ajouter-futur.py` utilise ce recueil et le modèle Piper pour produire les banques jouées et enregistrer les lectures du futur et les phrases avec « on ».

Le site se sert directement depuis ce dossier. Le Service Worker conserve l’application et les lectures des deux temps hors connexion après le premier chargement complet.

Lectures générées avec Piper, voix française `fr_FR-siwis-medium`. Les fichiers MP3 regroupent plusieurs lectures. Leurs positions et durées figurent dans les banques de phrases.
Le script `scripts/reprendre-voix.py` reprend les sujets coordonnés, les liaisons après les verbes et les formes de « jouer » et « colorier ». Il s’exécute avec Python, Piper et FFmpeg, en lui passant le chemin du modèle de voix. L’option `--ent` régénère uniquement les phrases à la troisième personne du pluriel.
Le script `scripts/reviser-liaisons.py` vérifie les transcriptions des deux banques et régénère les lectures qui comportent une liaison à retirer.
Les portraits animaliers ont été générés pour ce jeu. DM Sans et DM Serif Display sont distribuées sous licence SIL Open Font License.
