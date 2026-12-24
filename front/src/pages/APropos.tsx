import { useEffect, useState } from "react";
import { Link } from "react-router";
import { api } from "../api.ts";
import { Formulaire } from "../composants/Formulaire.tsx";
import secours from "../projets.json";

export type Projet = { id?: number; titre: string; resume: string; technos: string[]; lien: string | null; demo: string | null; ordre?: number };
const Lien = ({ vers, children }: { vers: string | null; children: string }) =>
  !vers ? null : /^\/(?![/\\])/.test(vers) ? <Link to={vers.replace(/\.html$/, "")}>{children}</Link>
    : vers.startsWith("https://") ? <a href={vers} rel="noopener">{children}</a> : null;

export function APropos() {
  // La copie embarquée s'affiche tout de suite, puis celle du serveur la remplace.
  const [projets, setProjets] = useState<Projet[]>(secours);
  useEffect(() => { api<Projet[]>("GET", "/api/contenu/projets").then(setProjets).catch(() => {}); }, []);
  return (
    <main id="contenu" className="page">
      <h1>Maxime Cottavoz</h1>
      <p className="chapo">Étudiant en Master 2 Génie Logiciel à l'université de Bordeaux. Je code surtout en Java et en C, avec un goût pour les systèmes, les bases de données et les méthodes formelles. Ici, c'est mon terrain de jeu.</p>
      <h2>Projets</h2>
      {projets.map((p) => (
        <article key={p.id ?? p.titre} className="projet">
          <div><h3>{p.titre}</h3><p className="doux">{p.technos.join(", ")}</p></div>
          <div><p>{p.resume}</p><p className="liens"><Lien vers={p.demo}>Essayer</Lien> <Lien vers={p.lien}>Voir le code</Lien></p></div>
        </article>
      ))}
      <h2 id="contact">M'écrire</h2>
      <Formulaire bouton="Envoyer le message" className="contact" action={async (corps, surReveil) => {
        await api("POST", "/api/contenu/messages", { corps, surReveil });
        return "Message envoyé. Je te réponds par e-mail.";
      }}>
        <label>Nom <input name="nom" autoComplete="name" maxLength={80} required /></label>
        <label>E-mail <input name="email" type="email" autoComplete="email" spellCheck={false} maxLength={254} required /></label>
        <label className="large">Message <textarea name="message" rows={6} maxLength={4000} required /></label>
        <label className="piege" aria-hidden="true">Site <input name="site" tabIndex={-1} autoComplete="off" /></label>
      </Formulaire>
    </main>
  );
}
