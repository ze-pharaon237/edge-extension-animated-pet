# Ngblays - animated Pets

Extension Microsoft Edge (Manifest V3) qui affiche un petit animal animé en bas de chaque page. Il se repose, se balade et réagit au clic. Plusieurs animaux, chacun avec ses propres animations. Le premier est le **chat**.

Projet local, objectif actuel : une première version testable.

## Installer en local

1. Ouvrir `edge://extensions`.
2. Activer le **Mode développeur**.
3. **Charger l'extension décompressée** → choisir ce dossier.
4. Après une modification : bouton **Recharger** sur la carte de l'extension, puis recharger la page.

## Structure

```
manifest.json        Déclaration de l'extension (liste aussi les fichiers des animaux)
pets.js              Registre vide PETS + réglages par défaut
pets/<id>/<id>.js    Un animal : ses animations, frames, taille, vitesse
pets/<id>/atlas.*    Toutes ses frames dans une image + coordonnées (généré)
pets/<id>/*.png      Ses planches normalisées, une par animation (source de l'atlas)
pets/<id>/src/       Images brutes du générateur
content.js           Injecte le pet dans la page + machine à états
pet.css              Style du pet
popup.html / .js     Choix de l'animal, afficher / masquer, couleurs
icons/               Icônes de l'extension
```

## Animaux

| Animal | Animations |
|---|---|
| Chat (`cat`) | idle, walk, click, drag, jump, fall, land, climb, groom, sleep |
