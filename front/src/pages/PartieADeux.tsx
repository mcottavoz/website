import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { api, message } from "../api.ts";
import { REVEIL } from "../composants/Formulaire.tsx";
import { consigne, Plateau } from "../composants/Plateau.tsx";
import { adversaire, aMoiDeJouer, type Joueur, type Match } from "../matchs.ts";
import { rejouer } from "../regles.ts";
import { useSession } from "../session.tsx";

const FINS = { jeu: "", abandon: " par abandon", temps: " au temps" };

function Place({ signe, joueur, tour }: { signe: "X" | "O"; joueur: Joueur; tour: boolean }) {
  return (
    <p className={"place" + (tour ? " tour" : "")}>
      <b className={signe.toLowerCase()}>{signe}</b> <span translate="no">{joueur.pseudo}</span>
      <span className="doux">{joueur.elo}{joueur.gain != null && ` (${joueur.gain > 0 ? "+" : ""}${joueur.gain})`}</span>
    </p>
  );
}

export function PartieADeux() {
  const { id } = useParams();
  const { profil, attente } = useSession();
  const aller = useNavigate();
  const [match, setMatch] = useState<Match | null>(null);
  const [avis, setAvis] = useState<{ texte: string; erreur?: boolean } | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const [copie, setCopie] = useState(false);
  const [certain, setCertain] = useState(false);
  const vuA = useRef(Date.now()), occupe = useRef(false);
  const chemin = "/api/contenu/matchs/" + id;
  const reveil = () => setAvis({ texte: REVEIL });

  // Une réponse plus ancienne que ce qu'on affiche ne doit pas faire reculer la partie.
  const recevoir = (m: Match) => setMatch((a) =>
    (a && a.id === m.id && (m.coups.length < a.coups.length || (a.etat === "finie" && m.etat !== "finie")) ? a : m));

  // Même pendant mon tour : l'adversaire peut abandonner.
  const suivre = !!match && match.etat !== "finie", aMonTour = !!match && aMoiDeJouer(match);
  useEffect(() => {
    if (!profil) return;
    api<Match>("GET", chemin, { surReveil: reveil }).then((m) => { setMatch(m); setAvis(null); })
      .catch((e) => setAvis({ texte: message(e), erreur: true }));
  }, [profil, chemin]);
  useEffect(() => {
    if (!profil || !suivre) return;
    let minuteur = 0, fini = false;
    // Toutes les 2 secondes, puis plus lentement si personne ne touche à la page.
    const boucle = async () => {
      if (!document.hidden && !occupe.current) {
        try { const m = await api<Match>("GET", chemin); if (!fini) { recevoir(m); setAvis(null); } } catch { /* prochain tour */ }
      }
      if (!fini) minuteur = window.setTimeout(boucle, Date.now() - vuA.current > 180_000 ? 15_000 : aMonTour ? 5000 : 2000);
    };
    minuteur = window.setTimeout(boucle, 2000);
    const vu = () => { vuA.current = Date.now(); };
    const retour = () => { if (!document.hidden) { vu(); clearTimeout(minuteur); boucle(); } };
    addEventListener("pointerdown", vu); addEventListener("pointermove", vu);
    document.addEventListener("visibilitychange", retour);
    return () => {
      fini = true; clearTimeout(minuteur);
      removeEventListener("pointerdown", vu); removeEventListener("pointermove", vu);
      document.removeEventListener("visibilitychange", retour);
    };
  }, [profil, suivre, aMonTour, chemin]);

  if (!profil) {
    return (
      <main id="contenu" className="page etroite">
        <h1>On te défie au Super Morpion</h1>
        {attente ? <p className="doux">Un instant…</p> : (
          <>
            <p>Il te faut un compte pour jouer, garder tes résultats et être classé. Tu reviendras ici juste après.</p>
            <p className="actions"><Link className="bouton" to={`/compte?retour=/morpion/${id}#inscription`}>Créer un compte</Link>{" "}
              <Link to={`/compte?retour=/morpion/${id}`}>J'en ai déjà un</Link></p>
          </>
        )}
      </main>
    );
  }
  if (!match) {
    return <main id="contenu" className="page etroite"><h1>Super Morpion</h1>
      <p className={avis?.erreur ? "erreur" : "doux"} role="status">{avis?.texte ?? "Chargement de la partie…"}</p>
      {avis?.erreur && <Link to="/morpion">Retour au Super Morpion</Link>}</main>;
  }

  const agir = async (action: string, corps?: unknown) => {
    if (occupe.current) return;
    occupe.current = true; setEnvoi(true); setAvis(null);
    try {
      const m = await api<Match | null>("POST", `${chemin}/${action}`, { corps, surReveil: reveil });
      if (m) { setMatch(m); setAvis(null); } else aller("/morpion");
    } catch (e) {
      setAvis({ texte: message(e), erreur: true });
      await api<Match>("GET", chemin).then(setMatch).catch(() => {});
    }
    occupe.current = false; setEnvoi(false); setCertain(false);
  };
  const jouer = (coup: number) => {
    const numero = match.coups.length;
    setMatch({ ...match, coups: [...match.coups, coup] }); // affiché tout de suite, confirmé ensuite
    agir("coups", { coup, numero });
  };
  const lien = `${location.origin}/morpion/${id}`;
  const partager = async () => {
    if (navigator.share && matchMedia("(pointer: coarse)").matches) {
      await navigator.share({ title: "Super Morpion", text: `${profil.nom} te défie au Super Morpion`, url: lien }).catch(() => {});
    } else {
      await navigator.clipboard.writeText(lien).then(() => setCopie(true)).catch(() => {});
    }
  };

  if (match.etat === "attente") {
    return (
      <main id="contenu" className="page etroite">
        {match.aMoi ? (
          <>
            <h1>Envoie ce lien à ton pote</h1>
            <p>La partie commence dès qu'il l'ouvre et te rejoint. Tu peux fermer la page, elle t'attendra.</p>
            <label>Lien de la partie <input readOnly value={lien} onFocus={(e) => e.target.select()} /></label>
            <p className="actions">
              <button type="button" onClick={partager}>{copie ? "Lien copié" : "Partager le lien"}</button>{" "}
              <button type="button" className="second" onClick={() => agir("abandon")} disabled={envoi}>Annuler la partie</button>
            </p>
            <p className="doux" role="status">En attente d'un adversaire…</p>
          </>
        ) : (
          <>
            <h1><span translate="no">{match.createur}</span> te défie</h1>
            <p>Celui qui commence est tiré au sort. La partie compte pour le classement.</p>
            <button type="button" onClick={() => agir("rejoindre")} disabled={envoi}>Rejoindre la partie</button>
          </>
        )}
        {avis && <p className={avis.erreur ? "erreur" : "doux"} role="status">{avis.texte}</p>}
      </main>
    );
  }

  const partie = rejouer(match.coups), aMoi = aMoiDeJouer(match), autre = adversaire(match)!;
  const tour = partie.joueur === 1 ? "X" : "O";
  const annonce = match.etat === "finie"
    ? (match.resultat === "nul" ? "Match nul." : !match.moi ? `${(match.resultat === "X" ? match.x : match.o)!.pseudo} a gagné${FINS[match.fin!]}.`
      : `Tu as ${match.resultat === match.moi ? "gagné" : "perdu"}${FINS[match.fin!]}.`)
    : aMoi ? consigne(partie) : `Au tour de ${(tour === "X" ? match.x : match.o)!.pseudo}…`;
  return (
    <main id="contenu" className="page">
      <div className="jeu">
        <div className="panneau">
          <h1 className="petit">{match.moi ? <>Contre <span translate="no">{autre.pseudo}</span></> : "Partie en cours"}</h1>
          <p className="annonce" role="status">{annonce}</p>
          <Place signe="X" joueur={match.x!} tour={match.etat === "encours" && tour === "X"} />
          <Place signe="O" joueur={match.o!} tour={match.etat === "encours" && tour === "O"} />
          {avis && <p className={avis.erreur ? "erreur" : "doux"} role="status">{avis.texte}</p>}
          <p className="actions">
            {match.reclamable && <button type="button" onClick={() => agir("reclamer")} disabled={envoi}>Réclamer la victoire</button>}
            {match.etat === "encours" && match.moi && (certain
              ? <><button type="button" className="danger" onClick={() => agir("abandon")} disabled={envoi}>Oui, j'abandonne</button>{" "}
                  <button type="button" className="second" onClick={() => setCertain(false)}>Continuer</button></>
              : <button type="button" className="second" onClick={() => setCertain(true)}>Abandonner</button>)}
            {match.etat === "finie" && <Link className="bouton" to="/morpion">Mes parties et le classement</Link>}
          </p>
          {match.etat === "encours" && !aMoi && match.moi && !match.reclamable
            && <p className="doux">Sans réponse pendant 3 jours, tu pourras réclamer la victoire.</p>}
        </div>
        <Plateau partie={partie} dernier={match.coups.at(-1)} jouer={aMoi && !envoi ? jouer : undefined} />
      </div>
    </main>
  );
}
