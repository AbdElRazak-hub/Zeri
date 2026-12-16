# Zëri · l'albanais à l'oreille

Application web (installable sur téléphone) pour apprendre l'albanais depuis le français : leçons audio guidées façon Pimsleur (anticipation, construction par la fin, rappels espacés), interface ludique façon Duolingo (série, XP, chemin, exercices).

**Démo :** https://abdelrazak-hub.github.io/Zeri/

## Comment ça marche
- `lesson1.js` : le script de la leçon (blocs, phrases, questions, exercices). Le moteur place seul les rappels.
- `app.js` : moteur de leçon, micro (reconnaissance vocale `sq-AL` dans Chrome, enregistrement de secours ailleurs), exercices, progression locale.
- `tools/collect.js` + `tools/gen_audio.py` : listent toutes les phrases et génèrent les voix avec les voix neuronales gratuites de Microsoft Edge (`sq-AL-AnilaNeural`, `sq-AL-IlirNeural`, narrateur `fr-FR-DeniseNeural`).
- `.github/workflows/deploy.yml` : à chaque push sur `main`, génère les voix et publie sur GitHub Pages.

## Ajouter une leçon
Écrire le script sur le modèle de `lesson1.js`, pousser : les voix sont générées automatiquement.

En local : `node tools/collect.js > keys.json && pip install edge-tts && python tools/gen_audio.py && python -m http.server`.
