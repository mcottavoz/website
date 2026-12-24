import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { api, message } from "../api.ts";
import { Formulaire, REVEIL } from "../composants/Formulaire.tsx";
import { useSession } from "../session.tsx";
import type { Projet } from "./APropos.tsx";

const C = "/api/contenu";
type Message = { id: number; nom: string; email: string; message: string; lu: boolean; recuLe: string };
const date = new Intl.DateTimeFormat("fr-FR", { dateStyle: "long", timeStyle: "short" });

/** Demande confirmation au second clic, puis montre l'erreur éventuelle. */
function Confirmer({ texte, action }: { texte: string; action: () => Promise<void> }) {
  const [pret, setPret] = useState(false), [erreur, setErreur] = useState("");
  const minuteur = useRef(0);
  useEffect(() => () => clearTimeout(minuteur.current), []);
  return <button type="button" className="danger" onClick={async () => {
    clearTimeout(minuteur.current);
    if (!pret) { setErreur(""); setPret(true); minuteur.current = window.setTimeout(() => setPret(false), 4000); return; }
    setPret(false);
    await action().catch((e) => setErreur(message(e)));
  }}>{erreur || (pret ? "Confirmer ?" : texte)}</button>;
}

export function Admin() {
  const { profil, attente } = useSession();
  const [messages, setMessages] = useState<Message[] | null>(null);
  const [projets, setProjets] = useState<Projet[]>([]);
  const [neuf, setNeuf] = useState(false), [vide, setVide] = useState(false);
  const [avis, setAvis] = useState("Chargement…");
  const admin = profil?.role === "ADMIN";
  const lireMessages = () => api<Message[]>("GET", C + "/messages", { surReveil: () => setAvis(REVEIL) }).then(setMessages);
  const lireProjets = () => api<Projet[]>("GET", C + "/projets").then(setProjets);
  useEffect(() => { if (admin) lireMessages().then(lireProjets).catch((e) => setAvis(message(e))); }, [admin]);

  if (!admin || !messages) {
    return <main id="contenu" className="page"><h1>Gérer le site</h1>
      <p role="status">{attente || admin ? avis : profil ? "Cette page est réservée à l'admin du site."
        : <Link to="/compte?retour=/admin">Connecte-toi pour continuer</Link>}</p></main>;
  }
  const edition = (p: Projet) => (
    <details key={p.id ?? "neuf"} open={!p.id}>
      <summary>{p.titre || "Nouveau projet"}</summary>
      <Formulaire bouton="Enregistrer le projet" className="contact" action={async (d) => {
        const corps = { ...d, ordre: Number(d.ordre), technos: d.technos.split(",") };
        await (p.id ? api("PUT", `${C}/projets/${p.id}`, { corps }) : api("POST", C + "/projets", { corps }));
        await lireProjets(); setNeuf(false);
      }}>
        <label>Titre <input name="titre" defaultValue={p.titre} maxLength={80} autoComplete="off" required /></label>
        <label>Ordre <input name="ordre" type="number" defaultValue={p.ordre} required /></label>
        <label className="large">Résumé <textarea name="resume" rows={4} defaultValue={p.resume} maxLength={1000} required /></label>
        <label className="large">Technologies, séparées par des virgules <input name="technos" defaultValue={p.technos.join(", ")} autoComplete="off" /></label>
        <label>Lien du code <input name="lien" defaultValue={p.lien ?? ""} placeholder="https://…" autoComplete="off" /></label>
        <label>Lien de démo <input name="demo" defaultValue={p.demo ?? ""} placeholder="https://… ou /mur" autoComplete="off" /></label>
      </Formulaire>
      {p.id && <Confirmer texte="Supprimer le projet" action={async () => { await api("DELETE", `${C}/projets/${p.id}`); await lireProjets(); }} />}
    </details>
  );
  return (
    <main id="contenu" className="page">
      <h1>Gérer le site</h1>
      <h2>Messages</h2>
      {!messages.length && <p className="doux">Aucun message pour l'instant.</p>}
      {messages.map((m) => (
        <article key={m.id} className={m.lu ? "message" : "message nouveau"}>
          <strong>{m.nom}</strong> <a href={"mailto:" + encodeURIComponent(m.email).replace("%40", "@")}>{m.email}</a>
          <div className="doux">{date.format(new Date(m.recuLe))}</div>
          <p>{m.message}</p>
          <div className="actions">
            {!m.lu && <button type="button" onClick={() => api("POST", `${C}/messages/${m.id}/lu`).then(lireMessages)}>Marquer comme lu</button>}{" "}
            <Confirmer texte="Supprimer" action={async () => { await api("DELETE", `${C}/messages/${m.id}`); await lireMessages(); }} />
          </div>
        </article>
      ))}
      <h2>Projets</h2>
      {projets.map(edition)}
      {neuf ? edition({ titre: "", resume: "", technos: [], lien: null, demo: null, ordre: Math.max(-1, ...projets.map((p) => p.ordre!)) + 1 })
        : <p className="actions"><button type="button" onClick={() => setNeuf(true)}>Ajouter un projet</button></p>}
      <h2>Mur de pixels</h2>
      <p>Efface tous les dessins, sans retour possible.</p>
      {vide ? <p role="status">Le mur est vide.</p>
        : <Confirmer texte="Effacer le mur" action={async () => { await api("DELETE", C + "/mur"); setVide(true); }} />}
    </main>
  );
}
