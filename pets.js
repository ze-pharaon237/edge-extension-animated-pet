// Registre des animaux. Chaque fichier pets/<id>/<id>.js s'y ajoute avec PETS.<id> = {...}
// Pour ajouter un animal : créer pets/<id>/<id>.js puis l'ajouter dans manifest.json (content_scripts.js).
// La popup charge automatiquement les fichiers pets/ listés dans le manifest.
const PETS = {};

// Réglages stockés dans chrome.storage.local (lus par content.js, écrits par popup.js)
// petScale = taille globale du pet en % (20 à 500) : affichage et vitesse de balade suivent
// colors = { <id>: ["#rrggbb", "#rrggbb", "#rrggbb"] } couleurs choisies par animal
// jumpKey = touche à maintenir + clic dans la zone pour faire sauter le pet ("none" = clic seul),
//           code clavier (AltLeft, ShiftRight…) ou Alt / Control / Shift (gauche ou droite)
// zoneWidth / zoneHeight = zone autour du pet (px) où le clic le fait sauter, showZone = la rendre visible
// runSpeed = vitesse de course (px/s) quand on l'envoie vers un point (touche + clic hors de la zone, à sa hauteur)
// blockZoneClick / blockRunClick = le clic qui fait sauter (dans la zone) / courir (à côté) n'est pas transmis
//   à la page (pas de lien suivi, pas de téléchargement Alt+clic). Le clic sur le pet lui-même est toujours bloqué.
// platforms = éléments solides de la page (images, boutons, barres…) : le pet se pose dessus en tombant, s'arrête
//   parfois sur un mur rencontré (sinon les murs sont transparents), cherche parfois un sol plus haut pour y
//   sauter (portée = zone de clic zoneWidth × zoneHeight) et redescend parfois
const SETTINGS_DEFAULTS = {
  pet: "cat",
  enabled: true,
  petScale: 100,
  colors: {},
  jumpKey: "AltLeft",
  zoneWidth: 600,
  zoneHeight: 300,
  showZone: false,
  platforms: true,
  runSpeed: 250,
  blockZoneClick: true,
  blockRunClick: true,
};
