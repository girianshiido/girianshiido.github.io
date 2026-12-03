# J’apprends la conjugaison

Jeu de conjugaison au présent des verbes du premier groupe. Chaque partie propose dix phrases et fait travailler les six personnes grammaticales. Le profil, les scores et le réglage sonore sont enregistrés sur l’appareil.
Le profil conserve le niveau atteint, commun aux modes avec et sans aide. La banque utilisée par le jeu, `niveaux.json`, est produite par `scripts/construire-niveaux.py` à partir du recueil `phrases.json` et du modèle Piper.

Le site se sert directement depuis ce dossier. Le Service Worker conserve l’application et les 600 lectures de phrases hors connexion après le premier chargement complet.

Lectures générées avec Piper, voix française `fr_FR-siwis-medium`. Les fichiers MP3 regroupent plusieurs lectures. Leurs positions et durées figurent dans `phrases.json`.
Le script `scripts/reprendre-voix.py` reprend les sujets coordonnés, les liaisons après les verbes et les formes de « jouer » et « colorier ». Il s’exécute avec Python, Piper et FFmpeg, en lui passant le chemin du modèle de voix. L’option `--ent` régénère uniquement les phrases à la troisième personne du pluriel.
Les portraits animaliers ont été générés pour ce jeu. DM Sans et DM Serif Display sont distribuées sous licence SIL Open Font License.
