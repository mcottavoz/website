import { useEffect, useState, type ReactNode } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router";
import { api, ErreurApi, type Reveil } from "../api.ts";
import { Formulaire, REVEIL } from "../composants/Formulaire.tsx";
import { useSession, type Profil } from "../session.tsx";
import { ecrire, lire } from "../stockage.ts";

const A = "/api/auth";
// Seulement une page de ce site.
const sur = (r: string | null) => (r && /^\/(mur|admin|morpion(\/[a-z0-9]+)?)$/.test(r) ? r : null);

const Email = () => <label>E-mail <input name="email" type="email" autoComplete="username" spellCheck={false} required /></label>;
const MotDePasse = ({ nom = "motDePasse", titre = "Mot de passe", neuf }: { nom?: string; titre?: string; neuf?: boolean }) => (
  <label>{titre}
    <input name={nom} type="password" autoComplete={neuf ? "new-password" : "current-password"} minLength={neuf ? 12 : undefined} required />
    {neuf && <small>12 caractères au moins. Une phrase fait très bien l'affaire.</small>}
  </label>
);
export const Pseudo = ({ valeur }: { valeur?: string }) => (
  <label>Pseudo
    <input name="pseudo" defaultValue={valeur} autoComplete="nickname" spellCheck={false} minLength={3} maxLength={12} required />
    <small>3 à 12 lettres, chiffres ou tirets. Il s'écrira sur l'affiche.</small>
  </label>
);

export function Compte() {
  const { profil, attente, reveil, pseudo, entrer, sortir } = useSession();
  const { hash } = useLocation(), aller = useNavigate();
  const [params] = useSearchParams();
  const [jeton, setJeton] = useState<{ usage: string; valeur: string } | null>(null);
  const [annonce, setAnnonce] = useState("");
  const [vue, valeur] = hash.slice(1).split("=");

  useEffect(() => {
    // Gardé sur l'appareil : le lien de confirmation s'ouvre souvent dans un autre onglet.
    const retour = sur(params.get("retour"));
    if (retour) ecrire("retour", retour);
  }, [params]);
  useEffect(() => {
    if (!valeur || !["confirmer", "reinitialiser"].includes(vue)) return;
    setJeton({ usage: vue, valeur });
    aller("/compte", { replace: true }); // le jeton ne reste ni dans l'adresse ni dans l'historique
  }, [vue, valeur]);

  const connecter = async (corps: { email: string; motDePasse: string }, surReveil: Reveil) => {
    const p = await api<Profil>("POST", A + "/connexion", { corps, surReveil });
    entrer(p);
    const retour = sur(lire("retour"));
    ecrire("retour", null);
    if (!p.pseudoAChoisir) aller(retour ?? "/");
  };
  const versConnexion = (texte: string) => { setJeton(null); sortir(); setAnnonce(texte); aller("/compte", { replace: true }); };
  const page = (titre: string, contenu: ReactNode) => <main id="contenu" className="page etroite"><h1>{titre}</h1>{contenu}</main>;

  if (jeton?.usage === "confirmer") {
    return page("Confirme ton adresse", (
      <Formulaire bouton="Confirmer mon adresse" action={async (_, surReveil) => {
        await api("POST", A + "/inscription/confirmer", { corps: { jeton: jeton.valeur }, surReveil });
        versConnexion("Adresse confirmée. Tu peux te connecter.");
      }}><p>Dernière étape : ton compte sera créé et tu pourras te connecter.</p></Formulaire>));
  }
  if (jeton) {
    return page("Nouveau mot de passe", (
      <Formulaire bouton="Enregistrer le mot de passe" action={async (d, surReveil) => {
        await api("POST", A + "/mot-de-passe/reinitialiser", { corps: { jeton: jeton.valeur, ...d }, surReveil });
        versConnexion("Mot de passe changé. Tu peux te connecter.");
      }}><MotDePasse neuf titre="Nouveau mot de passe" /></Formulaire>));
  }
  if (attente) return page("Compte", <p className="doux" role="status">{reveil ? REVEIL : "Un instant…"}</p>);

  if (profil) {
    const choisir = async (d: Record<string, string>, surReveil: Reveil) => {
      entrer(await api<Profil>("POST", A + "/pseudo", { corps: d, surReveil }));
      return "C'est noté.";
    };
    if (profil.pseudoAChoisir) {
      return page("Choisis ton pseudo", <Formulaire bouton="Prendre ce pseudo" action={choisir}>
        <p>Il est unique, et il apparaît sur l'affiche, dans les parties et au classement.</p>
        <Pseudo valeur={profil.nom.slice(0, 12)} /></Formulaire>);
    }
    return page(profil.nom, (
      <>
        <p className="doux">{profil.email}</p>
        {profil.role === "ADMIN" && <p><Link to="/admin">Gérer le site</Link></p>}
        <Formulaire bouton="Se déconnecter" className="simple" action={async () => {
          await api("POST", A + "/deconnexion"); versConnexion("À bientôt.");
        }} />
        <details><summary>Changer de pseudo</summary>
          <Formulaire bouton="Changer de pseudo" action={choisir}><Pseudo /></Formulaire></details>
        <details><summary>Changer de mot de passe</summary>
          <Formulaire bouton="Changer et me déconnecter partout" action={async (corps, surReveil) => {
            await api("POST", A + "/mot-de-passe", { corps, surReveil });
            versConnexion("Mot de passe changé. Reconnecte-toi.");
          }}><MotDePasse nom="ancien" titre="Mot de passe actuel" /><MotDePasse nom="nouveau" titre="Nouveau mot de passe" neuf /></Formulaire>
        </details>
        <details><summary>Supprimer mon compte</summary>
          <Formulaire danger bouton="Supprimer définitivement" action={async (d, surReveil) => {
            // Le mot de passe est contrôlé avant tout effacement, puis les deux services oublient le compte.
            await api("POST", A + "/connexion", { corps: { email: profil.email, ...d }, surReveil });
            await api("DELETE", "/api/contenu/moi", { surReveil });
            await api("POST", A + "/compte/supprimer", { corps: d, surReveil });
            versConnexion("Ton compte est supprimé.");
          }}>
            <p>Ton compte et ton rang au classement seront effacés pour de bon, et tes parties en cours seront perdues. Tes dessins restent sur le mur, sans lien avec toi.</p>
            <MotDePasse />
          </Formulaire>
        </details>
      </>
    ));
  }

  if (vue === "inscription") {
    return page("Créer un compte", (
      <>
        <Formulaire bouton="Créer mon compte" action={async ({ pseudo: nom, ...d }, surReveil) => {
          await api("POST", A + "/inscription", { corps: { nom, ...d }, surReveil });
          return "C'est presque fini : ouvre le lien que tu viens de recevoir par e-mail. Regarde aussi dans les indésirables.";
        }}><Pseudo valeur={pseudo} /><Email /><MotDePasse neuf /></Formulaire>
        <p><Link to="/compte">J'ai déjà un compte</Link></p>
      </>
    ));
  }
  if (vue === "oubli") {
    return page("Mot de passe oublié", (
      <>
        <Formulaire bouton="Recevoir un lien" action={async (corps, surReveil) => {
          await api("POST", A + "/mot-de-passe/oubli", { corps, surReveil });
          return "Si un compte existe avec cette adresse, un lien vient d'y être envoyé.";
        }}><Email /></Formulaire>
        <p><Link to="/compte">Retour à la connexion</Link></p>
      </>
    ));
  }
  return page("Connexion", (
    <>
      {annonce && <p role="status">{annonce}</p>}
      <Formulaire bouton="Se connecter" action={async (d, r) => {
        try { await connecter(d as { email: string; motDePasse: string }, r); }
        catch (e) { setAnnonce(""); throw e instanceof ErreurApi ? e : new Error("Connexion impossible. Réessaie."); }
      }}><Email /><MotDePasse /></Formulaire>
      <p className="liens"><Link to="/compte#inscription">Créer un compte</Link> <Link to="/compte#oubli">Mot de passe oublié</Link></p>
    </>
  ));
}
