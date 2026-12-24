import { api, dejaConnecte, formulaire, moi, retenir } from "/api.js";

const $ = (id) => document.getElementById(id);
const A = "/api/auth";
let profil = null, jeton = null;

function montrer(vue) {
  for (const s of document.querySelectorAll("[data-vue]")) s.hidden = s.dataset.vue !== vue;
  document.querySelector(`[data-vue=${vue}] input`)?.focus({ preventScroll: true });
}

function router() {
  const [vue, valeur] = location.hash.slice(1).split("=");
  if (valeur && ["confirmer", "reinitialiser"].includes(vue)) {
    jeton = valeur;
    history.replaceState(null, "", location.pathname); // le jeton ne reste ni dans l'URL ni dans l'historique
    return montrer(vue);
  }
  if (profil) {
    $("p-nom").textContent = profil.nom;
    $("p-email").textContent = profil.email;
    $("p-admin").hidden = profil.role !== "ADMIN";
    return montrer("profil");
  }
  montrer(["inscription", "oubli"].includes(vue) ? vue : "connexion");
}

function deconnecte(message) {
  profil = null;
  retenir(false);
  location.hash = "connexion";
  router();
  if (message) document.querySelector("#f-connexion .retour").textContent = message;
}

formulaire($("f-connexion"), async (d, reveil) => {
  profil = await api("POST", A + "/connexion", d, reveil);
  retenir(true);
  $("f-connexion").reset();
  const retour = new URLSearchParams(location.search).get("retour");
  if (["/mur.html", "/morpion.html", "/admin.html"].includes(retour)) location.href = retour;
  else router();
});
formulaire($("f-inscription"), async (d, reveil) => {
  await api("POST", A + "/inscription", d, reveil);
  $("f-inscription").reset();
  return "C'est presque fini : ouvre le lien que tu viens de recevoir par e-mail. Regarde aussi dans les indésirables.";
});
formulaire($("f-oubli"), async (d, reveil) => {
  await api("POST", A + "/mot-de-passe/oubli", d, reveil);
  return "Si un compte existe avec cette adresse, un lien vient d'y être envoyé.";
});
formulaire($("f-confirmer"), async (_, reveil) => {
  await api("POST", A + "/inscription/confirmer", { jeton }, reveil);
  deconnecte("Adresse confirmée. Tu peux te connecter.");
});
formulaire($("f-reinitialiser"), async (d, reveil) => {
  await api("POST", A + "/mot-de-passe/reinitialiser", { jeton, ...d }, reveil);
  deconnecte("Mot de passe changé. Tu peux te connecter.");
});
formulaire($("f-changer"), async (d, reveil) => {
  await api("POST", A + "/mot-de-passe", d, reveil);
  $("f-changer").reset();
  deconnecte("Mot de passe changé. Reconnecte-toi.");
});
formulaire($("f-supprimer"), async (d, reveil) => {
  // Le mot de passe est contrôlé avant tout effacement, puis les deux services oublient le compte.
  await api("POST", A + "/connexion", { email: profil.email, ...d }, reveil);
  await api("DELETE", "/api/contenu/moi", undefined, reveil);
  await api("POST", A + "/compte/supprimer", d, reveil);
  $("f-supprimer").reset();
  deconnecte("Ton compte est supprimé.");
});
$("deconnexion").addEventListener("click", async (e) => {
  e.target.disabled = true;
  try { await api("POST", A + "/deconnexion"); deconnecte(); } finally { e.target.disabled = false; }
});

addEventListener("hashchange", router);
if (location.hash.includes("=") || !dejaConnecte()) router();
else {
  const attente = document.querySelector("[data-vue=chargement] p");
  moi(() => { attente.textContent = "Le service se réveille, cela peut prendre une minute ou deux…"; })
    .then((p) => { profil = p; router(); })
    .catch((e) => { attente.textContent = e.message; });
}
