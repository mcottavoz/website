import { createContext, use, useEffect, useState, type ReactNode } from "react";
import { api, dejaConnecte, ErreurApi, retenir } from "./api.ts";
import { ecrire, lire } from "./stockage.ts";

export type Profil = { nom: string; email: string; role: "ADMIN" | "MEMBRE"; pseudoAChoisir: boolean };
type Session = {
  profil: Profil | null;
  /** Vrai tant qu'on ne sait pas encore si le visiteur est connecté. */
  attente: boolean;
  reveil: boolean;
  /** Pseudo connu : celui du compte, ou celui tapé sur l'affiche. */
  pseudo: string;
  entrer: (p: Profil) => void;
  sortir: () => void;
  taper: (pseudo: string) => void;
};
const Contexte = createContext<Session | null>(null);
export const useSession = () => use(Contexte)!;

export function FournirSession({ children }: { children: ReactNode }) {
  const [profil, setProfil] = useState<Profil | null>(null);
  const [attente, setAttente] = useState(dejaConnecte);
  const [reveil, setReveil] = useState(false);
  const [pseudo, setPseudo] = useState(() => lire("pseudo") || "");

  const taper = (p: string) => { setPseudo(p); ecrire("pseudo", p || null); };
  const entrer = (p: Profil) => {
    retenir(true); setProfil(p); setAttente(false);
    if (!p.pseudoAChoisir) taper(p.nom);
  };
  const sortir = () => { retenir(false); setProfil(null); setAttente(false); taper(""); };

  useEffect(() => {
    if (!dejaConnecte()) return;
    api<Profil>("GET", "/api/auth/moi", { surReveil: () => setReveil(true) })
      .then(entrer)
      .catch((e) => { if (e instanceof ErreurApi && e.statut === 401) sortir(); else setAttente(false); })
      .finally(() => setReveil(false));
    // Une seule fois, au chargement.
  }, []);

  return <Contexte value={{ profil, attente, reveil, pseudo, entrer, sortir, taper }}>{children}</Contexte>;
}
