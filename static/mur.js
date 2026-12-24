const COULEURS = [
  ["Gomme", "#fbfcfa"], ["Rouge", "#e4432d"], ["Orange", "#f28a1c"], ["Jaune", "#f7c92e"],
  ["Vert", "#2f9e58"], ["Noir", "#17211f"], ["Menthe", "#8fd0b0"], ["Sapin", "#1d6b55"],
  ["Bleu", "#2456c9"], ["Violet", "#7a48b8"], ["Rose", "#ec7fae"], ["Brun", "#8a5a3b"],
];
const toile = document.getElementById("mur");
const L = +toile.dataset.l, H = +toile.dataset.h, E = 20;
toile.width = L * E; toile.height = H * E;
const ctx = toile.getContext("2d");
const palette = document.getElementById("palette");
const etat = document.getElementById("etat");

let grille = new Array(L * H).fill(0);
let couleur = 1, curseur = null, dernier = null;
let attente = new Map();   // cases peintes, pas encore envoyées
let envoi = false, version = 0, vuA = Date.now();

function dessiner() {
  for (let i = 0; i < grille.length; i++) {
    ctx.fillStyle = COULEURS[grille[i]][1];
    ctx.fillRect((i % L) * E, Math.floor(i / L) * E, E, E);
  }
  ctx.fillStyle = "rgba(23,33,31,.07)";
  for (let x = 1; x < L; x++) ctx.fillRect(x * E, 0, 1, H * E);
  for (let y = 1; y < H; y++) ctx.fillRect(0, y * E, L * E, 1);
  if (curseur && toile.matches(":focus-visible")) {
    ctx.lineWidth = 4; ctx.strokeStyle = "#fff";
    ctx.strokeRect(curseur.x * E + 2, curseur.y * E + 2, E - 4, E - 4);
    ctx.lineWidth = 2; ctx.strokeStyle = "#17211f";
    ctx.strokeRect(curseur.x * E, curseur.y * E, E, E);
  }
}

function dire(texte, erreur = false) {
  etat.textContent = texte;
  etat.classList.toggle("erreur", erreur);
}

const pluriel = (n, mot) => `${n.toLocaleString("fr-FR")} ${mot}${n > 1 ? "s" : ""}`;

async function appeler(url, options) {
  const r = await fetch(url, options);
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(d.erreur || "Le serveur ne répond pas."), { code: r.status });
  return d;
}

async function lire(visite = false) {
  const avant = version;
  try {
    const d = await appeler("/api/mur" + (visite ? "?visite=1" : ""));
    // Une réponse partie avant un coup de pinceau est périmée : on l'ignore.
    if (avant === version && !envoi) {
      grille = Array.from(d.grille, (c) => parseInt(c, 16));
      dessiner();
    }
    dire(`${pluriel(d.poses, "pixel")} posé${d.poses > 1 ? "s" : ""} en ${pluriel(d.visites, "visite")}. ` +
      `La base Neon a répondu en ${d.ms.toLocaleString("fr-FR")} ms.`);
  } catch (e) { dire(e.code ? e.message : "Connexion perdue. Nouvel essai dans un instant.", true); }
}

function peindre(x, y) {
  if (x < 0 || y < 0 || x >= L || y >= H) return;
  const i = y * L + x;
  if (grille[i] === couleur) return;
  grille[i] = couleur;
  attente.set(i, couleur);
  version++;
}

function trait(a, b) {
  const n = Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y), 1);
  for (let k = 0; k <= n; k++) peindre(Math.round(a.x + (b.x - a.x) * k / n), Math.round(a.y + (b.y - a.y) * k / n));
  dessiner();
}

async function envoyer() {
  if (envoi || !attente.size) return;
  envoi = true;
  const c = attente.values().next().value;
  const lot = [...attente].filter(([, v]) => v === c).slice(0, 64).map(([i]) => i);
  lot.forEach((i) => attente.delete(i));
  let pause = 0;
  try {
    await appeler("/api/pixels", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ couleur: c, cases: lot.map((i) => [i % L, Math.floor(i / L)]) }),
    });
    version++;
  } catch (e) {
    lot.forEach((i) => { if (!attente.has(i)) attente.set(i, c); });
    dire(e.code ? e.message : "Connexion perdue. Ton dessin sera renvoyé.", true);
    pause = 4000;
  }
  setTimeout(() => {
    envoi = false;
    if (!attente.size) lire();
  }, pause);
}

const position = (e) => {
  const r = toile.getBoundingClientRect();
  return { x: Math.floor((e.clientX - r.left) / r.width * L), y: Math.floor((e.clientY - r.top) / r.height * H) };
};
toile.addEventListener("pointerdown", (e) => {
  if (e.button) return;
  toile.setPointerCapture(e.pointerId);
  dernier = position(e); trait(dernier, dernier);
});
toile.addEventListener("pointermove", (e) => {
  if (!dernier) return;
  const p = position(e); trait(dernier, p); dernier = p;
});
for (const nom of ["pointerup", "pointercancel"]) toile.addEventListener(nom, () => { dernier = null; });

toile.addEventListener("keydown", (e) => {
  const pas = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
  if (!pas && e.key !== " ") return;
  e.preventDefault();
  curseur ??= { x: L >> 1, y: H >> 1 };
  if (pas) {
    curseur.x = Math.min(L - 1, Math.max(0, curseur.x + pas[0]));
    curseur.y = Math.min(H - 1, Math.max(0, curseur.y + pas[1]));
  } else peindre(curseur.x, curseur.y);
  dessiner();
});
toile.addEventListener("focus", () => { curseur ??= { x: L >> 1, y: H >> 1 }; dessiner(); });
toile.addEventListener("blur", dessiner);

function choisir(i, focus) {
  couleur = i;
  [...palette.children].forEach((b, j) => {
    b.setAttribute("aria-checked", j === i); b.tabIndex = j === i ? 0 : -1;
  });
  if (focus) palette.children[i].focus();
}
COULEURS.forEach(([nom, hex], i) => {
  const b = document.createElement("button");
  b.type = "button"; b.style.background = hex; b.title = nom;
  b.setAttribute("role", "radio"); b.setAttribute("aria-label", nom);
  b.addEventListener("click", () => choisir(i));
  palette.append(b);
});
palette.addEventListener("keydown", (e) => {
  const pas = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key];
  if (pas) { e.preventDefault(); choisir((couleur + pas + COULEURS.length) % COULEURS.length, true); }
});

for (const nom of ["pointermove", "keydown"]) addEventListener(nom, () => { vuA = Date.now(); });
document.addEventListener("visibilitychange", () => { if (!document.hidden) { vuA = Date.now(); lire(); } });
setInterval(envoyer, 400);
// Rien n'est demandé si l'onglet est caché ou inactif : la base gratuite peut dormir.
setInterval(() => {
  if (!document.hidden && !envoi && !attente.size && Date.now() - vuA < 120000) lire();
}, 5000);

choisir(1); dessiner(); lire(true);
