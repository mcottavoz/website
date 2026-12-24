import { api, creer, formulaire, moi } from "/api.js";

const $ = (id) => document.getElementById(id);
const C = "/api/contenu";

/** Un bouton qui demande confirmation au second clic, puis montre l'erreur éventuelle. */
function confirmer(bouton, action) {
  const texte = bouton.textContent;
  let minuteur;
  const remettre = () => { bouton.textContent = texte; delete bouton.dataset.pret; };
  bouton.addEventListener("click", async () => {
    clearTimeout(minuteur);
    if (!bouton.dataset.pret) {
      bouton.dataset.pret = "1";
      bouton.textContent = "Confirmer ?";
      minuteur = setTimeout(remettre, 4000);
      return;
    }
    bouton.disabled = true;
    try { await action(); remettre(); } catch (e) { bouton.textContent = e.message; }
    bouton.disabled = false;
  });
}

async function messages() {
  const liste = await api("GET", C + "/messages");
  $("messages").replaceChildren(...(liste.length ? liste.map((m) => {
    const lu = creer("button", { type: "button", textContent: "Marquer comme lu", hidden: m.lu });
    lu.addEventListener("click", async () => { await api("POST", `${C}/messages/${m.id}/lu`); messages(); });
    const suppr = creer("button", { type: "button", className: "danger", textContent: "Supprimer" });
    confirmer(suppr, async () => { await api("DELETE", `${C}/messages/${m.id}`); await messages(); });
    return creer("article", { className: "message" + (m.lu ? "" : " nouveau") },
      creer("strong", { textContent: m.nom }), " ",
      creer("a", { href: "mailto:" + encodeURIComponent(m.email).replace("%40", "@"), textContent: m.email }),
      creer("div", { className: "doux", textContent: new Date(m.recuLe).toLocaleString("fr-FR", { dateStyle: "long", timeStyle: "short" }) }),
      creer("p", { textContent: m.message }), lu, suppr);
  }) : [creer("p", { className: "doux", textContent: "Aucun message pour l'instant." })]));
}

function edition(p) {
  const bloc = $("modele-projet").content.firstElementChild.cloneNode(true);
  const form = bloc.querySelector("form");
  bloc.querySelector("summary").textContent = p.id ? p.titre : "Nouveau projet";
  for (const n of ["titre", "resume", "lien", "demo", "ordre"]) form.elements[n].value = p[n] ?? "";
  form.elements.technos.value = p.technos.join(", ");
  formulaire(form, async (d) => {
    const corps = { ...d, ordre: Number(d.ordre), technos: d.technos.split(",") };
    await (p.id ? api("PUT", `${C}/projets/${p.id}`, corps) : api("POST", C + "/projets", corps));
    await projets();
  });
  confirmer(form.querySelector(".danger"), async () => {
    if (p.id) { await api("DELETE", `${C}/projets/${p.id}`); await projets(); } else bloc.remove();
  });
  return bloc;
}
let suivant = 0;
async function projets() {
  const liste = await api("GET", C + "/projets");
  suivant = Math.max(-1, ...liste.map((p) => p.ordre)) + 1;
  $("projets").replaceChildren(...liste.map(edition));
}
$("ajouter").addEventListener("click", () => {
  const bloc = edition({ technos: [], ordre: suivant++ });
  bloc.open = true;
  $("projets").append(bloc);
  bloc.querySelector("input").focus();
});
confirmer($("effacer"), async () => { await api("DELETE", C + "/mur"); $("retour-mur").textContent = "Le mur est vide."; });

const acces = $("acces");
const reveil = () => { acces.textContent = "Les services se réveillent, cela peut prendre une minute ou deux…"; };
try {
  const p = await moi(reveil);
  if (!p) location.replace("/compte.html?retour=/admin.html");
  else if (p.role !== "ADMIN") acces.textContent = "Cette page est réservée à l'admin du site.";
  else {
    await api("GET", C + "/messages", undefined, reveil);
    await Promise.all([messages(), projets()]);
    acces.hidden = true;
    $("panneau").hidden = false;
  }
} catch (e) { acces.className = "erreur"; acces.textContent = e.message; }
