import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { api, message } from "../api.ts";
import type { Match } from "../matchs.ts";
import { useSession } from "../session.tsx";
import { REVEIL } from "./Formulaire.tsx";

/** Crée une partie à deux, puis ouvre sa page, où se trouve le lien à envoyer. */
export function Defier() {
  const { profil, attente } = useSession();
  const aller = useNavigate();
  const [etat, setEtat] = useState<{ texte: string; erreur?: boolean } | null>(null);
  if (!profil && !attente) return <Link className="bouton" to="/compte?retour=/morpion">Connecte-toi pour défier un pote</Link>;
  const creer = async () => {
    setEtat({ texte: "Création…" });
    try {
      const m = await api<Match>("POST", "/api/contenu/matchs", { surReveil: () => setEtat({ texte: REVEIL }) });
      aller("/morpion/" + m.id);
    } catch (e) { setEtat({ texte: message(e), erreur: true }); }
  };
  return (
    <>
      <button type="button" onClick={creer} disabled={!!etat && !etat.erreur}>Défier un pote</button>
      {etat && <p className={etat.erreur ? "retour erreur" : "retour"} role="status">{etat.texte}</p>}
    </>
  );
}
