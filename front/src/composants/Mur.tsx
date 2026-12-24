import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { Link } from "react-router";
import { api, ErreurApi, message } from "../api.ts";
import { COULEURS } from "../couleurs.ts";
import { useSession } from "../session.tsx";
import { REVEIL } from "./Formulaire.tsx";

const L = 48, H = 32, E = 20;
const FLECHES: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
type Point = { x: number; y: number };

/** Le mur partagé. En `apercu`, il se regarde seulement. */
export function Mur({ apercu }: { apercu?: boolean }) {
  const { profil, attente: inconnu } = useSession();
  const ouvert = !!profil && !apercu;
  const toile = useRef<HTMLCanvasElement>(null);
  const [couleur, setCouleur] = useState(1);
  const [avis, setAvis] = useState<{ texte: string; erreur?: boolean } | null>({ texte: "Chargement du mur…" });
  // Tout ce qui change à chaque pixel vit hors de React.
  const m = useRef({
    grille: new Array<number>(L * H).fill(0), attente: new Map<number, number>(), envoi: false, version: 0,
    vuA: Date.now(), dernier: null as Point | null, curseur: null as Point | null, lecture: false,
  }).current;

  const dessiner = () => {
    const ctx = toile.current?.getContext("2d");
    if (!ctx) return;
    m.grille.forEach((c, i) => { ctx.fillStyle = COULEURS[c][1]; ctx.fillRect((i % L) * E, Math.floor(i / L) * E, E, E); });
    if (apercu) return;
    ctx.fillStyle = "rgba(23,33,31,.07)";
    for (let x = 1; x < L; x++) ctx.fillRect(x * E, 0, 1, H * E);
    for (let y = 1; y < H; y++) ctx.fillRect(0, y * E, L * E, 1);
    if (ouvert && m.curseur && toile.current!.matches(":focus-visible")) {
      const { x, y } = m.curseur;
      ctx.lineWidth = 4; ctx.strokeStyle = "#fff"; ctx.strokeRect(x * E + 2, y * E + 2, E - 4, E - 4);
      ctx.lineWidth = 2; ctx.strokeStyle = "#17211f"; ctx.strokeRect(x * E, y * E, E, E);
    }
  };
  const lire = async (surReveil?: () => void) => {
    if (m.lecture) return;
    m.lecture = true;
    const avant = m.version;
    try {
      const d = await api<{ grille: string }>("GET", "/api/contenu/mur", { surReveil });
      // Une réponse partie avant un coup de pinceau est périmée : on l'ignore.
      if (avant === m.version && !m.envoi) { m.grille = Array.from(d.grille, (c) => parseInt(c, 16)); dessiner(); }
    } finally { m.lecture = false; }
  };
  const envoyer = async () => {
    if (m.envoi || !m.attente.size) return;
    m.envoi = true;
    const c = m.attente.values().next().value!;
    const lot = [...m.attente].filter(([, v]) => v === c).slice(0, 64).map(([i]) => i);
    lot.forEach((i) => m.attente.delete(i));
    let pause = 0;
    try {
      await api("POST", "/api/contenu/mur", {
        corps: { couleur: c, cases: lot.map((i) => [i % L, Math.floor(i / L)]) }, surReveil: () => setAvis({ texte: REVEIL }),
      });
      m.version++;
      setAvis(null);
    } catch (e) {
      if (e instanceof ErreurApi && e.statut === 401) m.attente.clear();
      else { lot.forEach((i) => m.attente.has(i) || m.attente.set(i, c)); pause = 4000; }
      setAvis({ texte: message(e), erreur: true });
    }
    setTimeout(() => { m.envoi = false; }, pause);
  };

  useEffect(() => {
    dessiner();
    lire(() => setAvis({ texte: REVEIL })).then(() => setAvis(null)).catch((e) => setAvis({ texte: message(e), erreur: true }));
    if (apercu) return;
    const vu = () => { m.vuA = Date.now(); };
    const retour = () => { if (!document.hidden) { vu(); if (!m.attente.size) lire().catch(() => {}); } };
    addEventListener("pointermove", vu); addEventListener("keydown", vu);
    document.addEventListener("visibilitychange", retour);
    const envois = setInterval(envoyer, 400);
    // Rien n'est demandé si l'onglet est caché ou inactif : la base et les services gratuits peuvent dormir.
    const lectures = setInterval(() => {
      if (!document.hidden && !m.envoi && !m.attente.size && Date.now() - m.vuA < 120_000) lire().catch(() => {});
    }, 5000);
    return () => {
      envoyer(); // ce qui vient d'être dessiné part avant de quitter la page
      removeEventListener("pointermove", vu); removeEventListener("keydown", vu);
      document.removeEventListener("visibilitychange", retour);
      clearInterval(envois); clearInterval(lectures);
    };
  }, []);

  const peindre = (x: number, y: number) => {
    const i = y * L + x;
    if (x < 0 || y < 0 || x >= L || y >= H || m.grille[i] === couleur) return;
    m.grille[i] = couleur; m.attente.set(i, couleur); m.version++;
  };
  const trait = (a: Point, b: Point) => {
    const n = Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y), 1);
    for (let k = 0; k <= n; k++) peindre(Math.round(a.x + (b.x - a.x) * k / n), Math.round(a.y + (b.y - a.y) * k / n));
    dessiner();
  };
  const ici = (e: PointerEvent): Point => {
    const r = toile.current!.getBoundingClientRect();
    return { x: Math.floor((e.clientX - r.left) / r.width * L), y: Math.floor((e.clientY - r.top) / r.height * H) };
  };
  const clavier = (e: KeyboardEvent) => {
    const pas = FLECHES[e.key];
    if (!ouvert || (!pas && e.key !== " ")) return;
    e.preventDefault();
    const c = (m.curseur ??= { x: L >> 1, y: H >> 1 });
    if (pas) { c.x = Math.min(L - 1, Math.max(0, c.x + pas[0])); c.y = Math.min(H - 1, Math.max(0, c.y + pas[1])); }
    else peindre(c.x, c.y);
    dessiner();
  };
  const choisirAuClavier = (e: KeyboardEvent<HTMLDivElement>) => {
    const pas = FLECHES[e.key];
    if (!pas) return;
    e.preventDefault();
    const i = (couleur + pas[0] + pas[1] + COULEURS.length) % COULEURS.length;
    setCouleur(i);
    (e.currentTarget.children[i] as HTMLElement).focus();
  };

  if (apercu) return <canvas ref={toile} className="mur" width={L * E} height={H * E} role="img" aria-label="Le mur tel qu'il est maintenant" />;
  return (
    <>
      <p className={avis?.erreur ? "erreur" : "doux"} role="status">
        {avis?.texte ?? (ouvert || inconnu ? "Choisis une couleur et dessine. Tout le monde voit le même mur."
          : <><Link to="/compte?retour=/mur">Connecte-toi</Link> pour dessiner. Tout le monde voit le même mur.</>)}
      </p>
      <canvas ref={toile} className={ouvert ? "mur ouvert" : "mur"} width={L * E} height={H * E} tabIndex={ouvert ? 0 : -1} role="application"
        aria-label="Mur de pixels. Flèches pour se déplacer, Espace pour poser un pixel."
        onPointerDown={(e) => {
          if (e.button || !ouvert) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          m.dernier = ici(e); trait(m.dernier, m.dernier);
        }}
        onPointerMove={(e) => { if (m.dernier) { const p = ici(e); trait(m.dernier, p); m.dernier = p; } }}
        onPointerUp={() => { m.dernier = null; }} onPointerCancel={() => { m.dernier = null; }}
        onKeyDown={clavier} onFocus={dessiner} onBlur={dessiner} />
      {ouvert && (
        <div className="palette" role="radiogroup" aria-label="Couleur" onKeyDown={choisirAuClavier}>
          {COULEURS.map(([nom, hex], i) => (
            <button key={nom} type="button" role="radio" title={nom} aria-label={nom} aria-checked={i === couleur}
              tabIndex={i === couleur ? 0 : -1} style={{ background: hex }} onClick={() => setCouleur(i)} />
          ))}
        </div>
      )}
    </>
  );
}
