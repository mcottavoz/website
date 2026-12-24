import { api, creer, moi } from "/api.js";
import { COULEURS } from "/couleurs.js";

const toile = document.getElementById("mur"), palette = document.getElementById("palette"), etat = document.getElementById("etat");
const L = 48, H = 32, E = 20;
toile.width = L * E; toile.height = H * E;
const ctx = toile.getContext("2d");
let grille = new Array(L * H).fill(0), couleur = 1, curseur = null, dernier = null;
let attente = new Map(), envoi = false, version = 0, vuA = Date.now(), ouvert = false;

function dessiner() {
  grille.forEach((c, i) => { ctx.fillStyle = COULEURS[c][1]; ctx.fillRect((i % L) * E, Math.floor(i / L) * E, E, E); });
  ctx.fillStyle = "rgba(23,33,31,.07)";
  for (let x = 1; x < L; x++) ctx.fillRect(x * E, 0, 1, H * E);
  for (let y = 1; y < H; y++) ctx.fillRect(0, y * E, L * E, 1);
  if (ouvert && curseur && toile.matches(":focus-visible")) {
    ctx.lineWidth = 4; ctx.strokeStyle = "#fff"; ctx.strokeRect(curseur.x * E + 2, curseur.y * E + 2, E - 4, E - 4);
    ctx.lineWidth = 2; ctx.strokeStyle = "#17211f"; ctx.strokeRect(curseur.x * E, curseur.y * E, E, E);
  }
}
function dire(texte, erreur = false) { etat.textContent = texte; etat.className = erreur ? "erreur" : "doux"; }
const reveil = () => dire("Le service se réveille, cela peut prendre une minute ou deux…");

function inviter() {
  if (ouvert) return dire("Choisis une couleur et dessine. Tout le monde voit le même mur.");
  etat.className = "doux";
  etat.replaceChildren("Tout le monde voit le même mur. ", creer("a", { href: "/compte.html?retour=/mur.html", textContent: "Connecte-toi" }), " pour dessiner.");
}

let lecture = false;
async function lire(surReveil) {
  if (lecture) return;
  lecture = true;
  const avant = version;
  try {
    const d = await api("GET", "/api/contenu/mur", undefined, surReveil);
    // Une réponse partie avant un coup de pinceau est périmée : on l'ignore.
    if (avant === version && !envoi) { grille = Array.from(d.grille, (c) => parseInt(c, 16)); dessiner(); }
  } finally { lecture = false; }
}

function peindre(x, y) {
  if (x < 0 || y < 0 || x >= L || y >= H || grille[y * L + x] === couleur) return;
  grille[y * L + x] = couleur;
  attente.set(y * L + x, couleur);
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
    await api("POST", "/api/contenu/mur", { couleur: c, cases: lot.map((i) => [i % L, Math.floor(i / L)]) }, reveil);
    version++;
    inviter();
  } catch (e) {
    if (e.statut === 401) { ouvert = false; attente.clear(); basculer(); lireSansBruit(); }
    else { lot.forEach((i) => attente.has(i) || attente.set(i, c)); dire(e.message, true); pause = 4000; }
  }
  setTimeout(() => { envoi = false; }, pause);
}

const position = (e) => {
  const r = toile.getBoundingClientRect();
  return { x: Math.floor((e.clientX - r.left) / r.width * L), y: Math.floor((e.clientY - r.top) / r.height * H) };
};
toile.addEventListener("pointerdown", (e) => {
  if (e.button || !ouvert) return;
  toile.setPointerCapture(e.pointerId);
  dernier = position(e); trait(dernier, dernier);
});
toile.addEventListener("pointermove", (e) => { if (dernier) { const p = position(e); trait(dernier, p); dernier = p; } });
for (const n of ["pointerup", "pointercancel"]) toile.addEventListener(n, () => { dernier = null; });
const FLECHES = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
toile.addEventListener("keydown", (e) => {
  const pas = FLECHES[e.key];
  if (!ouvert || (!pas && e.key !== " ")) return;
  e.preventDefault();
  curseur ??= { x: L >> 1, y: H >> 1 };
  if (pas) { curseur.x = Math.min(L - 1, Math.max(0, curseur.x + pas[0])); curseur.y = Math.min(H - 1, Math.max(0, curseur.y + pas[1])); }
  else peindre(curseur.x, curseur.y);
  dessiner();
});
toile.addEventListener("focus", () => { curseur ??= { x: L >> 1, y: H >> 1 }; dessiner(); });
toile.addEventListener("blur", dessiner);

function choisir(i, focus) {
  couleur = i;
  [...palette.children].forEach((b, j) => { b.setAttribute("aria-checked", j === i); b.tabIndex = j === i ? 0 : -1; });
  if (focus) palette.children[i].focus();
}
COULEURS.forEach(([nom, hex], i) => {
  const b = creer("button", { type: "button", title: nom });
  b.style.background = hex;
  b.setAttribute("role", "radio"); b.setAttribute("aria-label", nom);
  b.addEventListener("click", () => choisir(i));
  palette.append(b);
});
palette.addEventListener("keydown", (e) => {
  const pas = FLECHES[e.key];
  if (pas) { e.preventDefault(); choisir((couleur + pas[0] + pas[1] + COULEURS.length) % COULEURS.length, true); }
});
function basculer() { palette.hidden = !ouvert; toile.classList.toggle("ouvert", ouvert); inviter(); }
const lireSansBruit = () => lire().catch(() => {});

for (const n of ["pointermove", "keydown"]) addEventListener(n, () => { vuA = Date.now(); });
document.addEventListener("visibilitychange", () => { if (!document.hidden) { vuA = Date.now(); if (!attente.size) lireSansBruit(); } });
setInterval(envoyer, 400);
// Rien n'est demandé si l'onglet est caché ou inactif : la base et les services gratuits peuvent dormir.
setInterval(() => { if (!document.hidden && !envoi && !attente.size && Date.now() - vuA < 120_000) lireSansBruit(); }, 5000);

choisir(1); basculer(); dessiner();
dire("Chargement du mur…");
try {
  const [, compte] = await Promise.all([lire(reveil), moi(reveil)]);
  ouvert = !!compte;
  basculer();
} catch (e) { dire(e.message, true); }
