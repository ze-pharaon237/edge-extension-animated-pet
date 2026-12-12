const SVG_NS = "http://www.w3.org/2000/svg";
let settings = SETTINGS_DEFAULTS;
let pet, petId, el, zone, svg, matrix, raf;
let anim, start, idleUntil, last, x, target, dir;
let y = 0, vy = 0; // hauteur au-dessus du bas de l'écran (px), vitesse verticale (px/s, > 0 = vers le bas)
let vx = 0, angle = 0; // vitesse horizontale (px/s), inclinaison (deg)
let tx = 0, ty = 0; // position visée par la souris pendant le drag
let press = null; // souris enfoncée sur le pet : { x, y, offX, offY, dragging }
let hop = null; // saut vers un point en cours : { gravity } = gravité propre à ce saut
let platform = null; // élément de la page sur lequel le pet est posé (null = bas de l'écran)
let running = false; // walk en mode course (runTo) : plus rapide, voir walkFactor
let swallowing = false; // le clic en cours concerne le pet : la page ne reçoit aucun de ses événements
let climbNext = false; // course vers le bord demandée par un clic (climbAt) : grimpe en arrivant
let nextLook = 0; // balade : prochain moment où il peut chercher un sol plus haut (tryUp)
let demo = false; // animation lancée depuis la popup : jouée une seule fois, même si elle boucle d'habitude
let seq = null; // frames de l'animation en cours (seq, ou seq + loop répété + outro), null = toutes
let loopFrom = 0; // en fin de seq, reprend à cet index (0 = tout boucle ; jump : boucle sur la montée)
const keys = new Set(); // touches enfoncées (e.code), pour distinguer gauche / droite
const GRAVITY = 2000; // px/s²
const FOLLOW = 20; // réactivité du suivi de la souris (plus grand = plus collé)
const SWING = 0.03; // drag : inclinaison en degrés par px/s de vitesse
const MAX_ANGLE = 30; // drag : inclinaison max (deg)
const ARC = 0.3; // saut : hauteur de l'arc = distance × ARC (au-dessus du point le plus haut)
const HOP_SPEED = 450; // saut : vitesse horizontale max (px/s) → un saut plus loin dure plus longtemps
const HOP_TILT = 0.02; // saut : inclinaison en degrés par px/s de vitesse verticale
const HOP_MAX_ANGLE = 25; // saut : inclinaison max (deg)
const EDGE_CHANCE = 0.2; // balade : probabilité de viser un bord de l'écran
const CLIMB_CHANCE = 0.5; // arrivé au bord de l'écran en marchant : probabilité d'essayer de grimper
const FRONT = 0.88; // avant du pet (museau), en fraction de la case idle tourné vers la droite (= mur du sprite climb)
const WALL_TRY_CHANCE = 0.3; // balade qui rencontre un mur : probabilité de s'y arrêter pour monter (sinon passe devant)
const UP_CHANCE = 0.3; // fin de repos, et toutes les LOOK_EVERY ms en balade : probabilité de chercher un sol plus haut
const DOWN_CHANCE = 0.12; // mêmes moments, s'il est posé sur un élément : probabilité d'en redescendre (testé avant UP)
const LOOK_EVERY = 1000; // ms
const GROOM_CHANCE = 0.2; // fin du repos : probabilité de faire sa toilette au lieu de repartir
const SLEEP_CHANCE = 0.1; // fin du repos : probabilité de faire une sieste
// Plateformes : éléments de la page considérés comme solides (le pet s'y pose en tombant)
const SOLID_TAGS = new Set(["IMG", "VIDEO", "CANVAS", "SVG", "BUTTON", "INPUT", "TEXTAREA", "SELECT", "IFRAME", "PICTURE"]);
const MODIFIERS = { Alt: "altKey", Control: "ctrlKey", Shift: "shiftKey" };
const ease = (from, to, speed, dt) => from + (to - from) * (1 - Math.exp(-speed * dt));
const clamp = (v, min, max) => Math.max(min, Math.min(max, v));

// Le script est injecté au tout début du chargement (run_at: document_start) pour que les écouteurs
// souris / clavier ci-dessous passent AVANT ceux de la page. Le pet n'est créé qu'une fois <body> prêt.
function init() {
  if (document.body) chrome.storage.local.get(SETTINGS_DEFAULTS, apply);
}
if (document.body) init();
else addEventListener("DOMContentLoaded", init);
chrome.storage.onChanged.addListener(init);

// Popup « Tester une animation » : la joue une fois puis reprend sa vie (ignoré s'il est tenu ou en l'air).
// walk : part vers un point au hasard, comme une balade normale.
chrome.runtime.onMessage.addListener((m) => {
  if (!el || !pet.anims[m.play] || press || hop || (y > 0 && !platform)) return;
  if (m.play === "walk") {
    target = Math.random() * (innerWidth - boxW());
    dir = target > x ? 1 : -1;
  }
  play(m.play);
  demo = m.play !== "walk";
  const a = pet.anims[m.play];
  if (a.repeat) seq = frameIds(m.play, [...a.seq, ...a.loop, ...a.loop, ...a.outro]); // test : boucle interne courte
});

addEventListener("keydown", (e) => { keys.add(e.code); updateAim(e); }, true);
addEventListener("keyup", (e) => { keys.delete(e.code); updateAim(e); }, true);
addEventListener("blur", () => { keys.clear(); updateAim(null); });

// Curseur en croix quand un clic ferait sauter le pet (souris dans la zone + touche enfoncée)
let mouseX = -1, mouseY = -1, lastInput = null; // dernière position souris, dernier événement (état des touches)
function updateAim(e) {
  lastInput = e;
  const on = !!el && !press && !!e && jumpKeyDown(e) && inZone(mouseX, mouseY);
  document.documentElement?.classList.toggle("ngblays-aim", on); // ?. : page encore vide (document_start)
}

// Souris, interceptée en capture sur window (avant la page). Un clic concerne le pet s'il est fait
// sur lui, ou avec la touche dans la zone autour de lui. Dans ce cas toute la séquence
// (pointerdown → click / dblclick) est gardée : la page ne reçoit rien, rien ne change derrière.
for (const type of ["pointerdown", "mousedown", "pointerup", "mouseup", "click", "dblclick"]) {
  addEventListener(type, (e) => {
    if (!el) return;
    if (type === "pointerdown") {
      swallowing = false;
      if (e.button !== 0) return;
      if (el.contains(e.target)) grab(e);
      else if (!jumpKeyDown(e)) return;
      else if (inZone(e.clientX, e.clientY)) {
        if (!climbAt(e.clientX, innerHeight - e.clientY)) jumpTo(e.clientX, innerHeight - e.clientY);
        if (!settings.blockZoneClick) return; // la page reçoit aussi le clic
      } else if (inBand(e.clientY)) {
        // Hors de la zone mais à sa hauteur : court jusqu'au x cliqué
        runTo(e.clientX);
        if (!settings.blockRunClick) return; // la page reçoit aussi le clic
      } else return; // trop haut ou trop bas : rien, la page reçoit le clic
      swallowing = true;
    }
    if (!swallowing) return;
    e.preventDefault(); // pas de sélection de texte, de focus, de lien suivi ni de téléchargement (Alt+clic)
    e.stopImmediatePropagation();
    if (type === "pointerup") release();
  }, true);
}

// Clic sur le pet = appui + relâchement sans bouger. Glisser (> 5 px) = le pet est soulevé, puis tombe au relâchement.
function grab(e) {
  press = { x: e.clientX, y: e.clientY, offX: e.clientX - x, offY: innerHeight - y - e.clientY, dragging: false };
}

addEventListener("pointermove", (e) => {
  mouseX = e.clientX;
  mouseY = e.clientY;
  updateAim(e);
  if (!press || !el) return;
  if (!press.dragging && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 5) {
    press.dragging = true;
    hop = platform = null;
    vx = 0;
    el.style.cursor = "grabbing";
    play(anims("drag", "idle"));
  }
  if (press.dragging) {
    tx = e.clientX - press.offX;
    ty = innerHeight - e.clientY - press.offY;
  }
}, true); // capture : reçu avant la page (canvas, jeux, cartes stoppent souvent la propagation)

function release() {
  if (!press) return;
  if (press.dragging) {
    // vx et vy gardent la vitesse du lancer (calculées pendant le drag)
    play(y > 0 || vy < 0 ? anims("fall", "idle") : anims("land", "idle"));
  } else if (pet.anims.click) {
    play("click");
  }
  el.style.cursor = "";
  press = null;
}

// Première animation existante parmi celles demandées
function anims(...names) {
  return names.find((n) => pet.anims[n]);
}

function jumpKeyDown(e) {
  const k = settings.jumpKey;
  return k === "none" || (MODIFIERS[k] ? e[MODIFIERS[k]] : keys.has(k));
}

// Taille globale du pet (réglage petScale, en %) : hauteur affichée de idle, et vitesse de balade
// proportionnelle (sinon les pattes glissent). La vitesse de course (runSpeed) reste celle réglée.
function petH() {
  return pet.height * clamp(settings.petScale || 100, 20, 500) / 100;
}
function walkSpeed() {
  return pet.speed * petH() / pet.height;
}

// Atlas (pets/<id>/atlas.js, généré) : toutes les frames dans une image. Échelle d'affichage : px écran par px
// d'atlas, la hauteur de la case idle de l'atlas valant petH().
function atlasK() {
  return petH() / pet.atlas.cell[1];
}

// Largeur de référence du pet (case de idle) : position x = bord gauche de cette case
function boxW() {
  return pet.atlas.cell[0] * atlasK();
}

// Frames d'une animation → noms dans l'atlas : un nombre = frame de sa planche (sheet, par défaut le nom
// de l'animation), une chaîne "planche.i" = n'importe quelle frame de l'atlas (mélange entre animations)
function frameIds(name, list) {
  const sheet = pet.anims[name].sheet || name;
  return list.map((f) => (typeof f === "string" ? f : `${sheet}.${f}`));
}

// Zone : centrée horizontalement sur le pet, part de ses pattes et monte de zoneHeight
function zoneRect() {
  const cx = x + boxW() / 2;
  return { left: cx - settings.zoneWidth / 2, bottom: y, width: settings.zoneWidth, height: settings.zoneHeight };
}

function inZone(cx, cy) {
  const z = zoneRect(), fy = innerHeight - cy;
  return cx >= z.left && cx <= z.left + z.width && fy >= z.bottom && fy <= z.bottom + z.height;
}

// Saut vers le point cliqué (tout est relatif à la position actuelle du pet, au sol ou sur un élément) :
// - point plus haut que le pet : il saute pour le TOUCHER, le haut du pet atteint le point
//   au sommet du saut, puis il continue sa parabole et retombe plus loin, comme un vrai saut ;
// - sinon : arc qui l'amène à la hauteur du point (jamais plus haut que ses pattes), hauteur de l'arc
//   selon la distance. S'il n'y a rien à cet endroit, la parabole continue (autre élément ou sol).
function jumpTo(fx, fy) {
  const w = boxW();
  const x1 = clamp(fx - w / 2, 0, innerWidth - w);
  const touch = fy > y + petH();
  const y1 = clamp(fy, 0, y); // hauteur d'arrivée (cas « se poser »)
  const apex = touch ? Math.max(fy - petH(), y + 20) : y + Math.max(20, Math.hypot(x1 - x, y1 - y) * ARC);
  arc(x1, touch ? apex : y1, apex);
}

// Saut en parabole de la position actuelle jusqu'à (x1, y1) en passant par la hauteur apex.
function arc(x1, y1, apex) {
  platform = null;
  // rise = montée jusqu'au sommet, drop = descente du sommet jusqu'au point d'arrivée
  const rise = apex - y, drop = apex - y1;
  // Durée : celle de la gravité normale, allongée si besoin pour ne pas dépasser HOP_SPEED.
  // La gravité du saut est ensuite ajustée pour que l'arc tombe pile sur le point dans ce temps.
  const k = Math.sqrt(2 * rise) + Math.sqrt(2 * drop);
  const time = Math.max(k / Math.sqrt(GRAVITY), Math.abs(x1 - x) / HOP_SPEED);
  const gravity = (k / time) ** 2;
  vy = -Math.sqrt(2 * gravity * rise);
  vx = (x1 - x) / time;
  if (Math.abs(x1 - x) > 5) dir = x1 > x ? 1 : -1;
  hop = { gravity }; // jusqu'à l'atterrissage : même élan et même gravité, la parabole continue après le point
  play(anims("jump", "fall", "idle"));
}

// Clic plus haut que le pet et contre le bord de l'écran (à moins d'une demi-largeur du bord) : au lieu
// de sauter, il va au bord et essaie de grimper au mur. Retourne false si ça ne s'applique pas (→ saut).
function climbAt(fx, fy) {
  const w = boxW();
  if (!pet.anims.climb || fy <= y + petH() || (fx > w / 2 && fx < innerWidth - w / 2)) return false;
  if (press || hop || (y > 0 && !platform) || vy < 0) return false;
  const edge = fx < innerWidth / 2 ? 0 : innerWidth - w;
  if (Math.abs(edge - x) < 5) {
    x = edge;
    dir = edge ? 1 : -1;
    play("climb");
  } else {
    runTo(edge + w / 2);
    climbNext = true;
  }
  return true;
}

// Élément solide ? (image, vidéo, bouton, champ, ou bloc avec fond / bordure visible).
// Exclut le pet, html / body, les éléments minuscules, invisibles et les grands conteneurs de mise en page.
function isSolid(e, r) {
  if (e === el || e === document.body || e === document.documentElement) return false;
  if (r.width < 40 || r.height < 12 || r.height > innerHeight * 0.8) return false;
  if (SOLID_TAGS.has(e.tagName.toUpperCase())) return true;
  const s = getComputedStyle(e);
  if (s.visibility === "hidden" || +s.opacity < 0.3) return false;
  const bg = s.backgroundColor.match(/[\d.]+/g); // "rgb(r, g, b)" ou "rgba(r, g, b, a)"
  const border = parseFloat(s.borderTopWidth) > 0 && s.borderTopStyle !== "none";
  return (bg && (bg.length < 4 || +bg[3] > 0.5)) || s.backgroundImage !== "none" || border;
}

// Zone des pattes du pet (de 30 % à 70 % de sa largeur) : même zone pour se poser et pour rester posé
// (sinon il se pose avec une patte au bord, est jugé « hors de l'élément », retombe, se repose… en boucle)
function feet() {
  const w = boxW();
  return [x + w * 0.3, x + w * 0.7];
}

// Élément solide dont le bord haut a été franchi entre prevFoot et foot (coordonnées écran, y vers le bas),
// sous les pattes du pet (3 points de sonde). Le plus haut gagne.
// Largeur (px) de la zone des pattes au-dessus de l'élément r (≤ 0 : complètement à côté)
function overlap(r) {
  const [left, right] = feet();
  return Math.min(right, r.right) - Math.max(left, r.left);
}

function platformUnder(prevFoot, foot) {
  if (foot >= innerHeight) return null;
  const [left, right] = feet();
  let best = null;
  for (const px of [left, (left + right) / 2, right]) {
    for (const e of document.elementsFromPoint(px, foot)) {
      if (e === el) continue;
      const r = e.getBoundingClientRect();
      if (r.top < prevFoot - 1 || r.top > foot) continue; // bord haut pas franchi pendant cette image
      if (r.top < petH()) continue; // trop près du haut de l'écran : pas la place de s'y tenir
      // Se poser demande que les pattes soient assez au-dessus (10 % de la case), tomber qu'elles en soient
      // complètement sorties (voir loop) : cet écart évite la boucle « se pose / tombe » (tremblement au bord)
      if (overlap(r) < boxW() * 0.1) continue;
      if ((!best || r.top < best.r.top) && isSolid(e, r)) best = { e, r };
    }
  }
  return best;
}

// Mur : élément solide dont le pet vient de franchir le bord latéral (gauche s'il va à droite, d = 1) avec son
// avant (museau, FRONT), entre les positions x0 et x1, à hauteur de ses pattes ou de son ventre, et dont le haut
// est au-dessus de ses pattes. Comme les sols : seul un bord franchi compte (pas les éléments déjà derrière lui).
function wallHit(x0, x1, d) {
  const w = boxW(), f = d > 0 ? FRONT : 1 - FRONT;
  const f0 = x0 + w * f, f1 = x1 + w * f, foot = innerHeight - y;
  for (const py of [foot - 4, foot - petH() * 0.5]) {
    for (const e of document.elementsFromPoint(f1, py)) {
      if (e === el) continue;
      const r = e.getBoundingClientRect(), side = d > 0 ? r.left : r.right;
      if (d * (side - f0) < -0.5 || d * (side - f1) > 0 || r.top > foot - 4) continue;
      if (isSolid(e, r)) return { e, r, side };
    }
  }
  return null;
}

// x du pet collé au mur (son avant sur le bord du mur)
function wallX(wall, d) {
  return wall.side - boxW() * (d > 0 ? FRONT : 1 - FRONT);
}

// Mur rencontré en balade et choisi comme obstacle (sinon il passe devant, les murs sont transparents par défaut) :
// haut à sa portée (hauteur de la zone de clic, zoneHeight) et assez de place au-dessus : saute et se pose
// dessus ; sinon essaie de grimper (climb) et échoue.
function hitWall(wall) {
  const h = innerHeight - y - wall.r.top; // hauteur du haut du mur au-dessus des pattes
  if (h <= settings.zoneHeight && wall.r.top >= petH()) {
    // Atterrit les pattes au-dessus du bord du mur (centre à 0,4 case du bord, ou au milieu si l'élément est étroit)
    const w = boxW(), mid = (wall.r.left + wall.r.right) / 2;
    jumpOnto(wall.r, dir > 0 ? Math.min(wall.r.left + w * 0.4, mid) : Math.max(wall.r.right - w * 0.4, mid));
  } else play(anims("climb", "stop", "idle"));
}

// Saute pour se poser sur le haut de l'élément r, centre du pet en cx (le saut passe un peu au-dessus du bord)
function jumpOnto(r, cx) {
  const w = boxW(), y1 = innerHeight - r.top;
  arc(clamp(cx - w / 2, 0, innerWidth - w), y1, y1 + Math.max(20, petH() * 0.25));
}

// Descendre de l'élément où il est posé : saute juste au-delà d'un de ses bords (devant lui si possible),
// arc qui retombe à la même hauteur, pattes déjà hors de l'élément, puis la parabole continue vers le bas
// jusqu'au sol ou à un élément plus bas. Il ne peut donc pas retomber sur l'élément qu'il quitte.
function tryDown() {
  if (!platform) return false;
  const r = platform.getBoundingClientRect(), w = boxW();
  // Centre du pet tel que la zone des pattes (30-70 % de la case) soit juste à côté du bord
  const right = r.right + w * 0.25, left = r.left - w * 0.25;
  const fits = (cx) => cx - w / 2 >= 0 && cx + w / 2 <= innerWidth;
  const cx = [dir > 0 ? right : left, dir > 0 ? left : right].find(fits);
  if (cx === undefined) return false; // élément aussi large que l'écran : pas de bord accessible
  arc(cx - w / 2, y, y + Math.max(20, petH() * 0.25));
  return true;
}

// Sol plus haut à portée : haut d'un élément solide dans la zone de clic (zoneWidth × zoneHeight au-dessus des
// pattes), plus haut que les pattes, assez large et avec la place de s'y tenir. Sonde la zone par une grille
// de points (elementsFromPoint). Préfère les éléments devant lui ; au hasard parmi eux. Saute dessus si trouvé.
function tryUp() {
  if (!settings.platforms) return false;
  const z = zoneRect(), w = boxW(), foot = innerHeight - y, seen = new Map();
  for (let px = Math.max(0, z.left); px <= Math.min(innerWidth, z.left + z.width); px += w / 2) {
    for (let h = 30; h <= z.height && foot - h >= petH(); h += 30) {
      for (const e of document.elementsFromPoint(px, foot - h)) {
        if (e !== el && !seen.has(e)) seen.set(e, e.getBoundingClientRect());
      }
    }
  }
  const c = x + w / 2;
  const ok = [...seen].filter(([e, r]) => r.top < foot - 20 && r.top >= foot - z.height && r.top >= petH() &&
    r.width >= w * 0.6 && r.right > z.left && r.left < z.left + z.width && isSolid(e, r));
  const ahead = ok.filter(([, r]) => dir * ((r.left + r.right) / 2 - c) > 0);
  const list = ahead.length ? ahead : ok;
  if (!list.length) return false;
  const r = list[Math.floor(Math.random() * list.length)][1];
  jumpOnto(r, clamp(c, r.left + w * 0.3, r.right - w * 0.3)); // au plus près de sa position actuelle
  return true;
}

// Petite secousse de l'élément sur lequel le pet atterrit, plus forte si la chute est rapide.
// composite "add" : s'ajoute à la transformation existante de l'élément sans la remplacer.
function shake(e, speed) {
  const d = clamp(speed / 400, 1, 5);
  e.animate(
    [{ transform: "translateY(0)" }, { transform: `translateY(${d}px)` }, { transform: `translateY(${-d / 2}px)` }, { transform: "translateY(0)" }],
    { duration: 250, composite: "add" }
  );
}

// Bande horizontale de la zone (sa hauteur, toute la largeur de l'écran) : la course ne réagit qu'ici
function inBand(cy) {
  const z = zoneRect(), fy = innerHeight - cy;
  return fy >= z.bottom && fy <= z.bottom + z.height;
}

// Court jusqu'au x cliqué (pet centré sur ce x), au sol ou sur l'élément où il est posé, à la vitesse
// runSpeed. Ignoré s'il est tenu ou en l'air. Sur un élément, il tombe s'il dépasse le bord.
function runTo(cx) {
  if (press || hop || (y > 0 && !platform) || vy < 0) return;
  target = clamp(cx - boxW() / 2, 0, innerWidth - boxW());
  if (Math.abs(target - x) < 5) return;
  dir = target > x ? 1 : -1;
  play("walk"); // repart du début du cycle, à la cadence de course
  running = true;
}

// Vitesse de la marche : × runSpeed / speed en course. La cadence de l'animation suit la racine de ce
// rapport : bonds plus rapides ET plus longs (une cadence proportionnelle serait illisible).
function walkFactor() {
  return running ? Math.max(20, settings.runSpeed || 0) / walkSpeed() : 1; // min 20 px/s : jamais bloqué
}

// Applique les réglages : (re)crée le pet si besoin, met à jour les couleurs et la zone
function apply(s) {
  settings = s;
  if (!s.enabled || s.pet !== petId) remove();
  if (!s.enabled || !PETS[s.pet]) return;
  if (!el) create(s.pet);
  if (pet.colors) matrix.setAttribute("values", colorMatrix(s.colors[petId] || pet.colors.map((c) => c[1])));
  zone.style.display = s.showZone ? "" : "none";
}

function create(id) {
  petId = id;
  pet = PETS[id];

  el = document.createElement("div");
  el.id = "ngblays-pet";
  document.body.appendChild(el);

  zone = document.createElement("div");
  zone.id = "ngblays-zone";
  document.body.appendChild(zone);

  // Filtre de couleurs : sprite en rouge / vert / bleu purs → 3 couleurs choisies
  if (pet.colors) {
    svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("style", "position:absolute;width:0;height:0");
    const filter = document.createElementNS(SVG_NS, "filter");
    filter.id = "ngblays-colors";
    filter.setAttribute("color-interpolation-filters", "sRGB");
    matrix = document.createElementNS(SVG_NS, "feColorMatrix");
    matrix.setAttribute("type", "matrix");
    filter.append(matrix);
    svg.append(filter);
    document.body.appendChild(svg);
  }

  // Une seule image pour toutes les animations ; on ne change ensuite que la partie visible
  el.style.backgroundImage = `url(${chrome.runtime.getURL(`pets/${id}/${pet.atlas.file}`)})`;
  el.style.filter = pet.colors ? "url(#ngblays-colors)" : "";

  x = Math.random() * (innerWidth - petH());
  target = x;
  dir = 1;
  y = vx = vy = angle = 0;
  press = hop = platform = null;
  last = performance.now();
  play("idle");
  raf = requestAnimationFrame(loop);
}

function remove() {
  cancelAnimationFrame(raf);
  el?.remove();
  zone?.remove();
  svg?.remove();
  el = zone = svg = petId = null;
  document.documentElement.classList.remove("ngblays-aim");
}

// Rouge → couleur 1, vert → couleur 2, bleu → couleur 3 (le noir reste noir)
function colorMatrix(hexes) {
  const c = hexes.map((h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255));
  return [0, 1, 2].map((ch) => `${c[0][ch]} ${c[1][ch]} ${c[2][ch]} 0 0`).join(" ") + " 0 0 0 1 0";
}

function play(name) {
  const a = pet.anims[name];
  anim = name;
  running = false; // la course est réactivée par runTo juste après
  if (name !== "walk") climbNext = false;
  demo = false;
  // loop (optionnel) : frames rejouées un nombre de fois tiré dans repeat [min, max], entre seq et outro.
  // Sans repeat : seq joué une fois, puis loop en boucle sans fin (ex. jump : décollage puis montée).
  // Sans seq : toutes les frames de sa planche, dans l'ordre.
  const base = a.seq || [...Array(pet.atlas.sheets[a.sheet || name]).keys()];
  const n = a.repeat ? a.repeat[0] + Math.floor(Math.random() * (a.repeat[1] - a.repeat[0] + 1)) : 1;
  seq = frameIds(name, a.loop ? [...base, ...Array(n).fill(a.loop).flat(), ...(a.outro || [])] : base);
  loopFrom = a.loop && !a.repeat ? base.length : 0;
  start = performance.now();
  if (name === "idle") idleUntil = start + 3000 + Math.random() * 3000;
}

function loop() {
  // Une seule horloge (performance.now, comme play/start) : l'horodatage de requestAnimationFrame peut être
  // antérieur à un performance.now() pris juste avant → temps écoulé négatif → frame -1 → position NaN (chat figé).
  const now = performance.now();
  const dt = Math.min((now - last) / 1000, 0.1); // borné : évite un bond après un onglet en arrière-plan
  last = now;

  // Posé sur un élément : suit son bord haut (défilement), tombe s'il disparaît, sort de l'écran
  // ou si ses pattes ne sont plus au-dessus (marche au-delà du bord)
  if (platform && !press?.dragging) {
    const r = platform.getBoundingClientRect();
    if (!settings.platforms || !platform.isConnected || r.top < petH() || r.top > innerHeight || overlap(r) <= 0) {
      platform = null;
      // Quitte le rebord en marchant : garde son élan vers l'avant (sinon il tombe à la verticale le long du coin)
      if (anim === "walk") {
        vx = dir * walkSpeed() * walkFactor();
        play(anims("fall", "idle"));
      }
    } else {
      y = innerHeight - r.top;
    }
  }

  // Machine à états
  if (press?.dragging) {
    // Suit la souris en douceur, s'incline selon la vitesse (balancier)
    const px = x, py = y;
    x = ease(x, tx, FOLLOW, dt);
    y = ease(y, ty, FOLLOW, dt);
    vx = dt ? (x - px) / dt : 0;
    vy = dt ? -(y - py) / dt : 0;
    angle = ease(angle, clamp(vx * SWING, -MAX_ANGLE, MAX_ANGLE), 10, dt);
  } else if ((y > 0 && !platform) || vy < 0) {
    // En l'air : saut vers un point, ou vol après un lancer
    const prevY = y;
    vy += (hop ? hop.gravity : GRAVITY) * dt;
    y -= vy * dt;
    x += vx * dt; // en l'air, les murs sont transparents (sinon il reste vite coincé)
    if (hop) {
      angle = ease(angle, clamp(vy * HOP_TILT * dir, -HOP_MAX_ANGLE, HOP_MAX_ANGLE), 10, dt); // museau vers le haut puis vers le bas
      if (vy > 0 && anim !== "fall" && pet.anims.fall) play("fall");
    } else {
      vx = ease(vx, 0, 3, dt);
    }
    if (y >= innerHeight - petH()) vy = Math.max(vy, 0); // touche le haut de l'écran : retombe
    // En descendant : se pose sur un élément solide dont il vient de franchir le bord haut
    const p = settings.platforms && vy > 0 && y > 0 && platformUnder(innerHeight - prevY, innerHeight - y);
    if (p) {
      y = innerHeight - p.r.top;
      platform = p.e;
      shake(p.e, vy);
      vx = vy = 0;
      hop = null;
      play(anims("land", "idle"));
    } else if (y <= 0) {
      y = 0; vx = vy = 0; hop = null; play(anims("land", "idle"));
    }
  } else if (anim === "idle" && now > idleUntil && pet.anims.groom && Math.random() < GROOM_CHANCE) {
    play("groom"); // once : revient à idle à la fin
  } else if (anim === "idle" && now > idleUntil && pet.anims.sleep && Math.random() < SLEEP_CHANCE) {
    play("sleep"); // se couche, dort un moment (loop), se réveille, puis idle
  } else if (anim === "idle" && now > idleUntil && Math.random() < DOWN_CHANCE && tryDown()) {
    // posé sur un élément : en redescend (tryDown a lancé le saut)
  } else if (anim === "idle" && now > idleUntil && Math.random() < UP_CHANCE && tryUp()) {
    // saute sur un sol plus haut à portée (tryUp a lancé le saut)
  } else if (anim === "idle" && now > idleUntil) {
    const max = innerWidth - boxW();
    target = Math.random() < EDGE_CHANCE ? (x < max / 2 ? max : 0) : Math.random() * max; // bord : le plus éloigné
    dir = target > x ? 1 : -1;
    play(anims("go", "walk")); // go (once) : s'élance, puis next = walk
    climbNext = false;
  } else if (anim === "walk" && !running && now > nextLook && ((nextLook = now + LOOK_EVERY),
    (Math.random() < DOWN_CHANCE && tryDown()) || (Math.random() < UP_CHANCE && tryUp()))) {
    // balade (pas une course demandée) : de temps en temps, redescend ou saute sur un sol plus haut à portée
  } else if (anim === "walk") {
    // move (optionnel) = poids d'avancée par frame : avance surtout quand les pattes sont en l'air (pas de glisse)
    const a = pet.anims.walk, k = walkFactor();
    const m = a.move ? a.move[Math.floor(((now - start) / 1000) * a.fps * Math.sqrt(k)) % a.move.length] : 1;
    const avg = a.move ? a.move.reduce((t, v) => t + v, 0) / a.move.length : 1;
    const prevX = x;
    x += dir * walkSpeed() * k * (m / avg) * dt;
    // Murs transparents par défaut : en balade, un mur rencontré devient parfois un obstacle à franchir
    const wall = settings.platforms && !running && wallHit(prevX, x, dir);
    if (wall && Math.random() < WALL_TRY_CHANCE) {
      x = wallX(wall, dir); // s'arrête contre le mur
      hitWall(wall);
    } else if (dir * (target - x) <= 0) {
      // Arrivé au bord de l'écran : essaie parfois de grimper (toujours si demandé par un clic)
      const max = innerWidth - boxW();
      if (pet.anims.climb && (target <= 0 || target >= max) && (climbNext || Math.random() < CLIMB_CHANCE)) {
        x = target;
        dir = target > 0 ? 1 : -1; // face au mur
        play("climb");
      } else play(anims("stop", "idle")); // stop (once) : se réceptionne et se rassoit
    }
  }

  // Frame courante : seq = noms des frames de l'atlas à jouer (construit par play)
  const a = pet.anims[anim];
  // max(0) : play() appelé plus haut dans cette même image prend start = performance.now(), postérieur à now
  // → temps écoulé négatif → frame -1 (seq[-1] = undefined → plantage)
  let f = Math.max(0, Math.floor(((now - start) / 1000) * a.fps * (anim === "walk" ? Math.sqrt(walkFactor()) : 1)));
  // Fin d'une animation jouée une fois : enchaîne sur next (par défaut idle ; toujours idle en test popup)
  if ((a.once || demo) && f >= seq.length) { play(demo ? "idle" : a.next || "idle"); f = 0; }
  const id = seq[f < seq.length ? f : loopFrom + ((f - loopFrom) % (seq.length - loopFrom))];
  // [x, y, w, h] = rectangle recadré dans l'atlas ; ox = bord gauche / centre de la case idle, oy = bas / sol
  const [fx, fy, fw, fh, ox, oy] = pet.atlas.frames[id], k = atlasK();
  el.style.backgroundSize = `${pet.atlas.size[0] * k}px ${pet.atlas.size[1] * k}px`;
  el.style.backgroundPosition = `${-fx * k}px ${-fy * k}px`;

  x = clamp(x, 0, innerWidth - boxW());
  y = clamp(y, 0, innerHeight - petH());
  el.style.width = `${fw * k}px`;
  el.style.height = `${fh * k}px`;
  if (!press?.dragging && !hop) angle = ease(angle, 0, 8, dt); // se redresse en douceur
  el.style.transformOrigin = press?.dragging ? "50% 0" : "50% 50%"; // drag : pivot en haut (balancier)
  // Placé par rapport au centre de la case idle ; tourné vers la gauche, le décalage est mis en miroir
  const left = x + boxW() / 2 + (dir > 0 ? ox : -(ox + fw)) * k;
  el.style.transform = `translate(${left}px, ${-(y + oy * k)}px) rotate(${angle}deg) scaleX(${dir})`;

  updateAim(lastInput); // la zone bouge avec le pet : le curseur peut entrer / sortir sans bouger la souris
  if (settings.showZone) {
    const z = zoneRect();
    Object.assign(zone.style, { left: `${z.left}px`, bottom: `${z.bottom}px`, width: `${z.width}px`, height: `${z.height}px` });
  }
  raf = requestAnimationFrame(loop);
}
