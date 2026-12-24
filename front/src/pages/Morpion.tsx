import { useEffect, useState } from "react";
import { Link } from "react-router";
import { api, message } from "../api.ts";
import { Classement } from "../composants/Classement.tsx";
import { Defier } from "../composants/Defier.tsx";
import { REVEIL } from "../composants/Formulaire.tsx";
import { PartieIA } from "../composants/PartieIA.tsx";
import { adversaire, aMoiDeJouer, type Match } from "../matchs.ts";
import { useSession } from "../session.tsx";

const ecart = (n: number | null) => (n == null ? "" : ` (${n > 0 ? "+" : ""}${n})`);
function resume(m: Match) {
  if (m.etat === "attente") return "En attente d'un adversaire";
  const contre = "Contre " + adversaire(m)!.pseudo;
  if (m.etat === "encours") return `${contre} : ${aMoiDeJouer(m) ? "à toi de jouer" : "à son tour"}`;
  const issue = m.resultat === "nul" ? "nul" : m.resultat === m.moi ? "gagné" : "perdu";
  return `${contre} : ${issue}${ecart((m.moi === "X" ? m.x : m.o)!.gain)}`;
}

export function Morpion() {
  const { profil } = useSession();
  const [matchs, setMatchs] = useState<Match[] | null>(null);
  const [avis, setAvis] = useState("Chargement…");
  useEffect(() => {
    if (!profil) return;
    const arret = new AbortController();
    const charger = () => api<Match[]>("GET", "/api/contenu/matchs", { surReveil: () => setAvis(REVEIL), signal: arret.signal })
      .then(setMatchs).catch((e) => { if (!arret.signal.aborted) setAvis(message(e)); });
    charger();
    const revenir = () => { if (!document.hidden) charger(); };
    document.addEventListener("visibilitychange", revenir);
    return () => { arret.abort(); document.removeEventListener("visibilitychange", revenir); };
  }, [profil]);

  return (
    <main id="contenu" className="page">
      <PartieIA titre={<h1>Super Morpion</h1>} />
      <div className="deux">
        <section>
          <h2>Entre potes</h2>
          <Defier />
          {profil && (!matchs ? <p className="doux">{avis}</p>
            : !matchs.length ? <p className="doux">Aucune partie. Crée-en une et envoie le lien.</p>
            : <ul className="matchs">{matchs.map((m) => (
                <li key={m.id} className={aMoiDeJouer(m) ? "a-moi" : undefined}><Link to={"/morpion/" + m.id}>{resume(m)}</Link></li>
              ))}</ul>)}
        </section>
        <section>
          <h2>Classement</h2>
          <Classement />
          <p className="doux">Elo, comme aux échecs : tout le monde part de 1200, et battre plus fort que soi rapporte plus.</p>
        </section>
      </div>
    </main>
  );
}
