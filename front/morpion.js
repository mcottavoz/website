import { api, creer, dejaConnecte } from "/api.js";
import { coups, jouer, nouvelle, terminee } from "/morpion-regles.js";

const $ = (id) => document.getElementById(id);
const ia = new Worker("/morpion-ia.js", { type: "module" });
const NOMS = ["en haut à gauche", "en haut", "en haut à droite", "à gauche", "au centre", "à droite", "en bas à gauche", "en bas", "en bas à droite"];
let partie, dernier, numero = 0, niveau;

const boutons = [];
const grilles = NOMS.map((nom, g) => {
  const el = creer("div", { className: "grille" });
  el.setAttribute("role", "group");
  el.setAttribute("aria-label", "Grille " + nom);
  for (let c = 0; c < 9; c++) {
    const b = creer("button", { type: "button" });
    b.addEventListener("click", () => joueurJoue(g * 9 + c));
    boutons.push(b);
    el.append(b);
  }
  return el;
});
$("plateau").append(...grilles);

function afficher() {
  const permis = new Set(partie.joueur === 1 ? coups(partie) : []);
  const actives = new Set(coups(partie).map((c) => Math.floor(c / 9)));
  boutons.forEach((b, i) => {
    const v = partie.cases[i];
    b.textContent = v ? "XO"[v - 1] : "";
    b.className = (v === 2 ? "o" : "") + (i === dernier ? " dernier" : "");
    b.disabled = !permis.has(i);
    b.setAttribute("aria-label", `Case ${NOMS[i % 9]}, ${v ? "XO"[v - 1] : "vide"}`);
  });
  grilles.forEach((el, g) => {
    el.classList.toggle("active", actives.has(g));
    if (partie.grilles[g]) el.dataset.gagnant = "XO"[partie.grilles[g] - 1]; else delete el.dataset.gagnant;
  });
  $("tour").textContent = partie.finie ? ["Match nul.", "Tu as gagné !", "L'IA a gagné."][partie.gagnant]
    : partie.joueur === 1 ? (partie.suivante < 0 ? "À toi, où tu veux." : `À toi, grille ${NOMS[partie.suivante]}.`)
    : "L'IA réfléchit…";
}

function appliquer(coup) {
  jouer(partie, coup);
  dernier = coup;
  afficher();
  if (partie.finie) enregistrer();
}
function joueurJoue(coup) {
  if (partie.joueur !== 1 || !coups(partie).includes(coup)) return;
  appliquer(coup);
  if (partie.finie) return;
  const id = numero, debut = performance.now();
  ia.onmessage = ({ data }) => {
    // Une petite pause, pour voir son propre coup avant la réponse.
    setTimeout(() => { if (data.id === numero) appliquer(data.coup); }, Math.max(0, 450 - (performance.now() - debut)));
  };
  ia.postMessage({ id, partie, niveau });
}
function commencer() {
  numero++;
  niveau = document.querySelector("[name=niveau]:checked").value;
  partie = nouvelle();
  dernier = -1;
  afficher();
}
$("nouvelle").addEventListener("click", commencer);
for (const r of document.querySelectorAll("[name=niveau]")) r.addEventListener("change", commencer);

async function bilan() {
  if (!dejaConnecte()) {
    $("bilan").replaceChildren(creer("a", { href: "/compte.html?retour=/morpion.html", textContent: "Connecte-toi" }), " pour garder ton bilan.");
    return;
  }
  const b = await api("GET", "/api/contenu/parties");
  const compter = (n = 0, un, plusieurs) => `${n} ${n > 1 ? plusieurs : un}`;
  $("bilan").textContent = "Ton bilan : " + [compter(b.gagne, "victoire", "victoires"), compter(b.perdu, "défaite", "défaites"), compter(b.nul, "nul", "nuls")].join(", ") + ".";
}
async function enregistrer() {
  if (!dejaConnecte()) return;
  try {
    await api("POST", "/api/contenu/parties", { resultat: ["nul", "gagne", "perdu"][partie.gagnant], niveau });
    await bilan();
  } catch { $("bilan").textContent = "Cette partie n'a pas pu être enregistrée."; }
}
commencer();
bilan().catch(() => { $("bilan").textContent = ""; });
