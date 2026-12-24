import { api, creer, formulaire } from "/api.js";
import { COULEURS } from "/couleurs.js";

// --- Le paysage : MAXIME en pixels. Chacun peut gribouiller dessus, rien n'est enregistré.
const toile = document.getElementById("paysage");
const ctx = toile.getContext("2d");
const LETTRES = {
  M: ["10001", "11011", "10101", "10001", "10001", "10001", "10001"],
  A: ["01110", "10001", "10001", "11111", "10001", "10001", "10001"],
  X: ["10001", "10001", "01010", "00100", "01010", "10001", "10001"],
  I: ["111", "010", "010", "010", "010", "010", "111"],
  E: ["11111", "10000", "10000", "11110", "10000", "10000", "11111"],
};
const poser = (x, y, c) => { ctx.fillStyle = COULEURS[c][1]; ctx.fillRect(x, y, 1, 1); };

function paysage() {
  const etroit = matchMedia("(max-width: 760px)").matches;
  const l = (toile.width = etroit ? 44 : 96), h = (toile.height = etroit ? 28 : 32);
  const soleil = { x: Math.round(l * 0.8), y: h - 8 };
  for (let x = 0; x < l; x++) for (let y = 0; y < h; y++) {
    const fond = h - 9 + Math.round(2.4 * Math.sin(x / 7 + 1) + 1.2 * Math.sin(x / 3.1));
    const milieu = h - 5 + Math.round(1.8 * Math.sin(x / 9 + 4));
    let c = 0;
    if ((x - soleil.x) ** 2 + (y - soleil.y) ** 2 <= 42) c = 3;
    if (y >= fond) c = 6;
    if (y >= milieu) c = 7;
    poser(x, y, c);
  }
  const mot = "MAXIME", largeur = [...mot].reduce((s, a) => s + LETTRES[a][0].length + 1, -1);
  let x0 = etroit ? Math.floor((l - largeur) / 2) : 6;
  [...mot].forEach((lettre, i) => {
    LETTRES[lettre].forEach((ligne, y) => [...ligne].forEach((b, x) => b === "1" && poser(x0 + x, 5 + y, [1, 2, 4, 8, 9, 10][i])));
    x0 += LETTRES[lettre][0].length + 1;
  });
}
paysage();
matchMedia("(max-width: 760px)").addEventListener("change", paysage);

let dernier = null, teinte = 1;
const ici = (e) => {
  const r = toile.getBoundingClientRect();
  return [Math.floor((e.clientX - r.left) / r.width * toile.width), Math.floor((e.clientY - r.top) / r.height * toile.height)];
};
const trait = ([ax, ay], [bx, by]) => {
  const n = Math.max(Math.abs(bx - ax), Math.abs(by - ay), 1);
  for (let k = 0; k <= n; k++) poser(Math.round(ax + (bx - ax) * k / n), Math.round(ay + (by - ay) * k / n), teinte);
};
toile.addEventListener("pointerdown", (e) => { teinte = teinte % 11 + 1; dernier = ici(e); trait(dernier, dernier); });
toile.addEventListener("pointermove", (e) => { if (dernier) { const p = ici(e); trait(dernier, p); dernier = p; } });
for (const n of ["pointerup", "pointercancel"]) addEventListener(n, () => { dernier = null; });

// --- Les projets : une copie locale s'affiche tout de suite, puis celle du service la remplace.
const liste = document.getElementById("liste");
const surs = (lien) => /^(https:\/\/|\/(?![/\\]))/.test(lien || "");
function afficher(projets) {
  liste.replaceChildren(...projets.map((p) => creer("article", { className: "projet" },
    creer("div", {}, creer("h3", { textContent: p.titre }), creer("p", { className: "technos", textContent: p.technos.join(", ") })),
    creer("div", {}, creer("p", { textContent: p.resume }),
      creer("p", { className: "liens" },
        surs(p.demo) ? creer("a", { href: p.demo, textContent: "Essayer" }) : null,
        surs(p.lien) ? creer("a", { href: p.lien, textContent: "Voir le code", rel: "noopener" }) : null)))));
}
let aJour = false;
fetch("/projets.json").then((r) => r.json()).then((p) => { if (!aJour) afficher(p); }).catch(() => {});
api("GET", "/api/contenu/projets").then((p) => { aJour = true; afficher(p); }).catch(() => {});

const contact = document.getElementById("form-contact");
formulaire(contact, async (d, reveil) => {
  await api("POST", "/api/contenu/messages", d, reveil);
  contact.reset();
  return "Message envoyé. Merci, je te réponds par e-mail.";
});
