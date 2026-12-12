const $ = (id) => document.getElementById(id);
const store = chrome.storage.local;

// Charge les fichiers des animaux listés dans le manifest (une seule liste à maintenir)
async function loadPets() {
  const files = chrome.runtime.getManifest().content_scripts[0].js.filter((f) => f.startsWith("pets/"));
  for (const f of files) {
    await new Promise((ok) => {
      const s = document.createElement("script");
      s.src = f;
      s.onload = ok;
      document.head.append(s);
    });
  }
}

// Affiche un sélecteur par couleur de l'animal choisi
function renderColors(s) {
  const p = PETS[s.pet];
  $("colors").replaceChildren();
  $("colors-section").hidden = !p.colors;
  if (!p.colors) return;
  const current = s.colors[s.pet] || p.colors.map((c) => c[1]);
  p.colors.forEach(([label], i) => {
    const input = document.createElement("input");
    input.type = "color";
    input.value = current[i];
    input.oninput = () => {
      current[i] = input.value;
      s.colors[s.pet] = current;
      store.set({ colors: s.colors });
    };
    const row = document.createElement("label");
    row.append(input, label);
    $("colors").append(row);
  });
}

// Liste des animations de l'animal choisi (pour les jouer une fois dans l'onglet actif)
function renderDemo(s) {
  $("demo").replaceChildren(...Object.keys(PETS[s.pet].anims).map((n) => new Option(n)));
}

async function main() {
  await loadPets();
  const s = await store.get(SETTINGS_DEFAULTS);
  for (const [id, p] of Object.entries(PETS)) $("pet").add(new Option(p.name, id));
  $("pet").value = s.pet;
  $("enabled").checked = s.enabled;
  renderColors(s);
  renderDemo(s);

  $("play").onclick = async () => {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    chrome.tabs.sendMessage(tab.id, { play: $("demo").value });
  };
  $("enabled").onchange = () => store.set({ enabled: $("enabled").checked });
  $("pet").onchange = () => {
    s.pet = $("pet").value;
    store.set({ pet: s.pet });
    renderColors(s);
    renderDemo(s);
  };
  $("reset").onclick = () => {
    delete s.colors[s.pet];
    store.set({ colors: s.colors });
    renderColors(s);
  };

  // Réglages simples : l'id du champ = le nom du réglage
  for (const id of ["petScale", "jumpKey", "zoneWidth", "zoneHeight", "runSpeed", "showZone", "blockZoneClick", "blockRunClick", "platforms"]) {
    const input = $(id);
    const prop = input.type === "checkbox" ? "checked" : "value";
    input[prop] = s[id];
    input.oninput = () => store.set({ [id]: input.type === "number" ? Number(input.value) : input[prop] });
  }
}

main();
