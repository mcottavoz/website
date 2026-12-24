import { Link } from "react-router";
import { Affiche } from "../composants/Affiche.tsx";
import { Defier } from "../composants/Defier.tsx";
import { Mur } from "../composants/Mur.tsx";
import { PartieIA } from "../composants/PartieIA.tsx";
import { enPixels } from "../police.ts";
import { useSession } from "../session.tsx";

export function Accueil() {
  const { profil, attente, pseudo, taper } = useSession();
  return (
    <>
      <Affiche mot={enPixels(pseudo) ? pseudo : "BIENVENUE"} />
      <main id="contenu">
        {profil || attente ? (
          <p className="sous-affiche doux">Attrape une lettre et lance-la.</p>
        ) : (
          <div className="sous-affiche">
            <label>Ton pseudo
              <input name="pseudo" value={pseudo} onChange={(e) => taper(e.target.value.slice(0, 12))} maxLength={12}
                autoComplete="off" spellCheck={false} placeholder="lucas-33…" />
            </label>
            <Link className="bouton" to="/compte#inscription">Garder ce pseudo</Link>
            <p className="doux">Attrape une lettre et lance-la.</p>
          </div>
        )}
        <section>
          <PartieIA titre={<h2>Super Morpion</h2>}>
            <div className="defi">
              <p>La case que tu joues désigne la grille où l'autre devra jouer. Aligne trois grilles pour gagner.</p>
              <Defier />
              <Link to="/morpion">Mes parties et le classement</Link>
            </div>
          </PartieIA>
        </section>
        <section className="vers-mur">
          <Link to="/mur" aria-label="Ouvrir le mur"><Mur apercu /></Link>
          <div>
            <h2>Le mur</h2>
            <p>Un seul dessin pour tout le monde. Ce que tu y poses reste, jusqu'à ce que quelqu'un repasse dessus.</p>
            <Link className="bouton" to="/mur">Dessiner sur le mur</Link>
          </div>
        </section>
      </main>
    </>
  );
}
