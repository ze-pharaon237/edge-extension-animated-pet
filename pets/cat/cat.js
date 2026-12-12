// Chat. Images : pets/cat/atlas.png + atlas.js (générés depuis les planches <animation>.png, voir docs/sprites.md).
// height = hauteur affichée en px (hauteur d'une case idle), speed = vitesse de marche par défaut en px/s
// colors (optionnel) = [libellé, couleur par défaut] pour les zones rouge, verte, bleue du sprite.
//   Sans colors, les sprites sont affichés tels quels et la popup ne propose pas de couleurs.
// Par animation :
//   fps, once = joué une fois puis retour à idle (ou à next, ex. go → walk)
//   sheet (optionnel) = planche dont viennent les frames numérotées, par défaut le nom de l'animation
//   seq (optionnel) = frames à jouer, par défaut toutes celles de la planche. Un nombre = frame de la planche
//     (index à partir de 0), une chaîne "planche.i" = frame de n'importe quelle planche (ex. "jump.1").
//     Toutes les frames partagent le même repère (centre de la case idle, sol) : on peut les mélanger.
//   loop / repeat / outro (optionnels) = après seq, frames loop rejouées entre repeat[0] et repeat[1] fois, puis outro ;
//   loop sans repeat = seq joué une fois puis loop en boucle sans fin
//   move (optionnel, walk) = poids d'avancée par frame (0 = ne bouge pas, pattes au sol) ; la moyenne = speed
// idle et walk sont obligatoires. Optionnelles : go (s'élance avant une balade, once → walk),
// stop (s'arrête après une balade / course, once), click (clic), drag (soulevé à la souris),
// jump (montée d'un saut vers la souris), fall (chute), land (atterrissage, once),
// climb (essaie de grimper au bord de l'écran, mur à droite dans le sprite, once), groom (toilette au repos, once), sleep (sieste au repos, once).

PETS.cat = {
  name: "Chat",
  height: 96,
  speed: 60, // vitesse moyenne de la course (foulée ≈ longueur du corps par cycle)
  colors: [
    ["Pelage", "#f5a04a"],
    ["Ventre, museau, pattes", "#fff1dc"],
    ["Yeux", "#4caf50"],
  ],
  anims: {
    idle: { fps: 6 }, // 9 frames
    // Course bondissante (6 frames) : avance pendant les bonds
    walk: { fps: 10, move: [0, 1, 2, 2, 1, 0] },
    // Transitions de la balade (frames de jump) : s'accroupit avant de s'élancer ; à l'arrivée, se réceptionne
    // (écrasé) puis se rassoit, au lieu de passer d'un coup d'assis à la course et inversement
    go: { sheet: "jump", fps: 10, seq: [1, 1], once: true, next: "walk" },
    stop: { sheet: "jump", fps: 10, seq: [9, 9, 10, 11], once: true },
    click: { fps: 12, once: true }, // 9 frames
    // Soulevé à la souris : sursaute (click.1, yeux « >< ») puis se balance, clin d'œil (9 frames, tête immobile)
    drag: { fps: 6, seq: ["click.1", "click.1"], loop: [0, 1, 2, 3, 4, 5, 6, 7, 8] },
    // Essaie de grimper au mur à sa droite, glisse et boude (9 frames ; mur ≈ bord droit de la case idle).
    // Arrive en courant : se réceptionne (jump.9) avant de regarder le mur.
    // seq : frames répétées = pauses (regarde le mur, s'accroupit, en haut, surpris, boude)
    climb: {
      fps: 8, once: true,
      seq: ["jump.9", "jump.9", 0, 0, 0, 1, 1, 1, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 6, 7, 7, 7, 7, 7, 8, 8, 8, 8, 8],
    },
    // Toilette (12 frames) : 1 repos, 2 lève la patte, 3-4 lèche la patte, 5 patte au menton,
    // 6 frotte la joue, 7-8 redescend la patte, 9 frotte l'oreille, 10 lèche (oreilles couchées), 11-12 repos.
    groom: {
      fps: 6, once: true,
      seq: [0, 0, 1, 2, 3, 2, 3, 2, 3, 4, 5, 8, 5, 8, 6, 7, 9, 9, 9, 7, 10, 11, 11],
    },
    // Sieste (15 frames) : 1 assis, 2 s'allonge, 3 couché étiré, 4-5 dort queue enroulée,
    // 6 queue qui remue, 7-8 dort queue droite, 9-11 ouvre les yeux, 12 bâille, 13 s'étire, 14-15 assis.
    // seq = se couche, loop = dort (rejoué repeat [min, max] fois), outro = se réveille.
    // Commence par idle.3 (même dessin que le repos, yeux mi-clos) plutôt que sleep.0 (autre dessin assis).
    sleep: {
      // fps 8 : coucher et réveil fluides ; le sommeil répète chaque frame 4 fois (respiration lente)
      fps: 8, once: true,
      seq: ["idle.3", "idle.3", "idle.3", 1, 1, 2, 2, 3, 3, 3, 4, 4, 5, 5],
      loop: [6, 6, 6, 6, 7, 7, 7, 7, 6, 6, 6, 6, 7, 7, 7, 7, 5, 5, 5, 5], repeat: [8, 20],
      outro: [8, 8, 9, 9, 10, 10, 10, 11, 11, 11, 11, 11, 12, 12, 12, 13, 14, 14, 14],
    },
    // Saut, chute, atterrissage : planche jump (12 frames) : 1 assis, 2 accroupi, 3 poussée,
    // 4-5 montée, 6 sommet, 7-8 chute, 9 touche le sol, 10 écrasé, 11-12 assis.
    jump: { fps: 12, seq: [1, 2], loop: [3, 3, 4, 4] }, // décolle puis monte (boucle)
    fall: { sheet: "jump", fps: 10, seq: [5, 5], loop: [6, 6, 7, 7] }, // sommet puis chute (boucle)
    land: { sheet: "jump", fps: 12, seq: [8, 9, 9, 9, 10, 11], once: true }, // atterrit, se rassoit
  },
};
