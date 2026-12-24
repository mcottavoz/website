// Appels aux services. Les cookies de connexion sont HttpOnly : ce code ne les voit jamais.
import { ecrire, lire } from "./stockage.ts";

const ATTENTE_MAX = 150_000; // un service gratuit endormi met jusqu'à deux minutes à revenir
export type Reveil = () => void;

export class ErreurApi extends Error {
  statut: number;
  constructor(message: string, statut: number) { super(message); this.statut = statut; }
}

/** Appelle un service, en patientant s'il se réveille. `surReveil` prévient l'interface. */
async function envoyer(chemin: string, options: RequestInit, surReveil?: Reveil): Promise<Response> {
  const debut = Date.now();
  for (;;) {
    let r: Response | null = null;
    try { r = await fetch(chemin, options); } catch (e) {
      if (options.signal?.aborted) throw e;
      // réseau coupé ou service en cours de réveil
    }
    const type = r?.headers.get("content-type") || "";
    // Nos services ne répondent jamais en HTML : une telle réponse est la page d'attente de Render.
    if (r && !type.includes("html") && !([502, 503, 504].includes(r.status) && !type.includes("json"))) return r;
    if (Date.now() - debut > ATTENTE_MAX) throw new ErreurApi("Le service ne répond pas. Réessaie plus tard.", 0);
    surReveil?.();
    await new Promise((ok) => setTimeout(ok, 3000));
  }
}

// Simple repère, pour ne pas réveiller le service auth quand le visiteur n'a pas de compte.
export const dejaConnecte = () => lire("connecte") === "1";
export const retenir = (connecte: boolean) => ecrire("connecte", connecte ? "1" : null);

// Un seul onglet à la fois renouvelle la session.
const renouveler = () => {
  const appel = () => envoyer("/api/auth/rafraichir", { method: "POST" });
  return navigator.locks ? navigator.locks.request("session", appel) : appel();
};

type Suite = { corps?: unknown; surReveil?: Reveil; signal?: AbortSignal };

export async function api<T = void>(methode: string, chemin: string, { corps, surReveil, signal }: Suite = {}): Promise<T> {
  const options: RequestInit = { method: methode, signal };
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
    throw new ErreurApi(donnees?.erreur
      || (r.status === 401 ? "Connecte-toi pour continuer." : "Quelque chose a échoué. Réessaie."), r.status);
  }
  return donnees as T;
}
export const message = (e: unknown) => (e instanceof Error ? e.message : String(e));
