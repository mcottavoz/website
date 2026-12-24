import { useEffect, useState } from "react";
import { api } from "../api.ts";
import type { Rang } from "../matchs.ts";
import { useSession } from "../session.tsx";

export function Classement() {
  const { profil } = useSession();
  const [rangs, setRangs] = useState<Rang[] | null>(null);
  const [echec, setEchec] = useState(false);
  useEffect(() => { api<Rang[]>("GET", "/api/contenu/classement").then(setRangs).catch(() => setEchec(true)); }, []);
  if (echec) return <p className="doux">Le classement n'a pas pu être chargé. Recharge la page.</p>;
  if (!rangs) return <p className="doux">Chargement…</p>;
  if (!rangs.length) return <p className="doux">Personne n'est encore classé. La première partie à deux ouvre le bal.</p>;
  return (
    <table className="classement">
      <thead><tr><th scope="col">Rang</th><th scope="col">Joueur</th><th scope="col">Elo</th><th scope="col">Parties</th></tr></thead>
      <tbody>
        {rangs.map((r, i) => (
          <tr key={r.pseudo} className={r.pseudo === profil?.nom ? "moi" : undefined}>
            <td>{i + 1}</td><td translate="no">{r.pseudo}</td><td>{r.elo}</td><td>{r.parties}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
