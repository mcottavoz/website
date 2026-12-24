import { useEffect, useRef, useState, type ReactNode } from "react";
import { api, dejaConnecte } from "../api.ts";
import { jouer as jouerCoup, nouvelle, type Niveau, type Partie } from "../regles.ts";
import { consigne, Plateau } from "./Plateau.tsx";

const NIVEAUX: [Niveau, string][] = [["facile", "Facile"], ["normal", "Normal"], ["difficile", "Difficile"]];
type Bilan = { gagne?: number; perdu?: number; nul?: number };

/** Une partie contre l'IA. `children` s'affiche sous les réglages, ou sous le plateau sur téléphone. */
export function PartieIA({ titre, children }: { titre: ReactNode; children?: ReactNode }) {
  const [niveau, setNiveau] = useState<Niveau>("normal");
  const [partie, setPartie] = useState<Partie>(nouvelle);
  const [dernier, setDernier] = useState(-1);
  const [bilan, setBilan] = useState<Bilan | null>(null);
  const ia = useRef<Worker | null>(null), numero = useRef(0);

  useEffect(() => {
    ia.current = new Worker(new URL("../ia.worker.ts", import.meta.url), { type: "module" });
    return () => { numero.current++; ia.current?.terminate(); };
  }, []);

  const appliquer = (p: Partie, coup: number) => {
    const suite = structuredClone(p);
    jouerCoup(suite, coup);
    setPartie(suite);
    setDernier(coup);
    if (suite.finie && dejaConnecte()) {
      api("POST", "/api/contenu/parties", { corps: { resultat: ["nul", "gagne", "perdu"][suite.gagnant], niveau } })
        .then(() => api<Bilan>("GET", "/api/contenu/parties")).then(setBilan).catch(() => {});
    }
    return suite;
  };
  const jouer = (coup: number) => {
    const suite = appliquer(partie, coup);
    if (suite.finie) return;
    const id = ++numero.current, debut = performance.now();
    ia.current!.onmessage = ({ data }) => {
      // Une petite pause, pour voir son propre coup avant la réponse.
      setTimeout(() => { if (data.id === numero.current) appliquer(suite, data.coup); }, Math.max(0, 450 - (performance.now() - debut)));
    };
    ia.current!.postMessage({ id, partie: suite, niveau });
  };
  const commencer = (n: Niveau) => { numero.current++; setNiveau(n); setPartie(nouvelle()); setDernier(-1); };

  return (
    <div className="jeu">
      <div className="panneau">
        {titre}
        <p className="annonce" role="status">
          {partie.finie ? ["Match nul.", "Tu as gagné !", "L'IA a gagné."][partie.gagnant]
            : partie.joueur === 1 ? consigne(partie) : "L'IA réfléchit…"}
        </p>
        <fieldset className="choix">
          <legend>Niveau de l'IA</legend>
          {NIVEAUX.map(([n, nom]) => (
            <label key={n}><input type="radio" name="niveau" checked={niveau === n} onChange={() => commencer(n)} /> {nom}</label>
          ))}
        </fieldset>
        <button type="button" className="second" onClick={() => commencer(niveau)}>Nouvelle partie</button>
        {bilan && <p className="doux">Contre l'IA : {bilan.gagne ?? 0} gagnées, {bilan.perdu ?? 0} perdues, {bilan.nul ?? 0} nulles.</p>}
      </div>
      <Plateau partie={partie} dernier={dernier} jouer={partie.joueur === 1 ? jouer : undefined} />
      {children}
    </div>
  );
}
