import type { Partie } from "../regles.ts";
import { coups } from "../regles.ts";

export const ENDROITS = ["en haut à gauche", "en haut", "en haut à droite", "à gauche", "au centre", "à droite",
  "en bas à gauche", "en bas", "en bas à droite"];

/** Le plateau. `jouer` est absent quand ce n'est pas au joueur. */
export function Plateau({ partie, dernier, jouer }: { partie: Partie; dernier?: number; jouer?: (coup: number) => void }) {
  const permis = new Set(coups(partie));
  const actives = new Set([...permis].map((c) => Math.floor(c / 9)));
  return (
    <div className="plateau" role="group" aria-label="Plateau">
      {ENDROITS.map((endroit, g) => (
        <div key={g} className={"grille" + (actives.has(g) ? " active" : "")} role="group" aria-label={"Grille " + endroit}
          data-gagnant={partie.grilles[g] ? "XO"[partie.grilles[g] - 1] : undefined}>
          {ENDROITS.map((e, c) => {
            const i = g * 9 + c, v = partie.cases[i];
            return (
              <button key={c} type="button" disabled={!jouer || !permis.has(i)} onClick={() => jouer?.(i)}
                className={(v ? "xo"[v - 1] : "") + (i === dernier ? " dernier" : "")}
                aria-label={`Case ${e}, ${v ? "XO"[v - 1] : "vide"}`}>
                {v ? <span>{"XO"[v - 1]}</span> : null}
              </button>
            );
          })}
        </div>
      ))}
    </div>
  );
}
export const consigne = (p: Partie) => (p.suivante < 0 ? "À toi, où tu veux." : `À toi, grille ${ENDROITS[p.suivante]}.`);
