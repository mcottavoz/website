// Appels aux services. Les cookies de connexion sont HttpOnly : ce code ne les voit jamais.
const ATTENTE_MAX = 150_000; // un service gratuit endormi met une à deux minutes à revenir
const attendre = (ms) => new Promise((r) => setTimeout(r, ms));

export class ErreurApi extends Error {
  constructor(message, statut) { super(message); this.statut = statut; }
}

/** Appelle un service, en patientant s'il se réveille. `surReveil` prévient l'interface. */
async function envoyer(chemin, options, surReveil) {
  const debut = Date.now();
  for (;;) {
    let r = null;
    try { r = await fetch(chemin, options); } catch { /* réseau coupé ou service en cours de réveil */ }
    const type = r?.headers.get("content-type") || "";
    // Nos services ne répondent jamais en HTML : une telle réponse est la page d'attente de Render.
    const endormi = !r || type.includes("html") || ([502, 503, 504].includes(r.status) && !type.includes("json"));
    if (!endormi) return r;
    if (Date.now() - debut > ATTENTE_MAX) throw new ErreurApi("Le service ne répond pas. Réessaie plus tard.", 0);
    surReveil?.();
    await attendre(3000);
  }
}

// Un seul onglet à la fois renouvelle la session.
const renouveler = () => {
  const appel = () => envoyer("/api/auth/rafraichir", { method: "POST" });
  return navigator.locks ? navigator.locks.request("session", appel) : appel();
};

export async function api(methode, chemin, corps, surReveil) {
  const options = { method: methode };
  if (corps !== undefined) {
    options.headers = { "Content-Type": "application/json" };
    options.body = JSON.stringify(corps);
  }
  let r = await envoyer(chemin, options, surReveil);
  if (r.status === 401 && !chemin.endsWith("/connexion") && dejaConnecte()) {
    if ((await renouveler()).ok) r = await envoyer(chemin, options, surReveil);
    else retenir(false);
  }
  const donnees = r.headers.get("content-type")?.includes("json") ? await r.json() : null;
  if (!r.ok) {
    throw new ErreurApi(donnees?.erreur || (r.status === 401 ? "Connecte-toi pour continuer." : "Quelque chose a échoué. Réessaie."), r.status);
  }
  return donnees;
}

// Simple repère pour ne pas réveiller le service auth quand le visiteur n'a pas de compte.
export function dejaConnecte() {
  try { return localStorage.getItem("connecte") === "1"; } catch { return true; }
}
export function retenir(connecte) {
  try { connecte ? localStorage.setItem("connecte", "1") : localStorage.removeItem("connecte"); } catch { /* stockage bloqué */ }
}

export async function moi(surReveil) {
  if (!dejaConnecte()) return null;
  try { return await api("GET", "/api/auth/moi", undefined, surReveil); }
  catch (e) { if (e.statut === 401) return null; throw e; }
}

/** Branche un formulaire : bouton bloqué pendant l'envoi, message d'erreur ou de succès dessous. */
export function formulaire(form, action) {
  const retour = form.querySelector(".retour");
  const bouton = form.querySelector("button:not([type=button])");
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (bouton.disabled) return;
    bouton.disabled = true;
    retour.className = "retour";
    retour.textContent = "Envoi…";
    try {
      retour.textContent = (await action(Object.fromEntries(new FormData(form)),
        () => { retour.textContent = "Le service se réveille, cela peut prendre une minute ou deux…"; })) || "";
    } catch (err) {
      retour.classList.add("erreur");
      retour.textContent = err.message;
    }
    bouton.disabled = false;
  });
}

export function creer(balise, props = {}, ...enfants) {
  const el = Object.assign(document.createElement(balise), props);
  el.append(...enfants.filter((x) => x != null));
  return el;
}

for (const lien of document.querySelectorAll("nav a")) {
  if (new URL(lien.href).pathname === location.pathname && !lien.hash && location.pathname !== "/") lien.setAttribute("aria-current", "page");
}
