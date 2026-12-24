import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from "react";
import { enPixels, LETTRES } from "../police.ts";
import { useTheme } from "../theme.ts";

// Tout est mesuré en « pixels » du dessin : une lettre fait 5 sur 7.
const TEINTES = ["#e4432d", "#f28a1c", "#2f9e58", "#3b6fe0", "#8f5bd0", "#ec7fae"];
const GRAVITE = 95, REBOND = 0.5, RAYON = 3.1;
const doux = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

type Etat = "place" | "tenue" | "libre" | "retour";
type Corps = { x: number; y: number; a: number; vx: number; vy: number; va: number; etat: Etat; x0: number; y0: number; delai: number };
type Scene = { l: number; h: number; pas: number };

const fond = (s: Scene, x: number) => s.h - 9 + Math.round(2.4 * Math.sin(x / 7 + 1) + 1.2 * Math.sin(x / 3.1));
const devant = (s: Scene, x: number) => s.h - 5 + Math.round(1.8 * Math.sin(x / 9 + 4));
const sol = (s: Scene, x: number) => Math.min(fond(s, x), devant(s, x));

function melanger(a: string, b: string, t: number) {
  const n = (c: string, i: number) => parseInt(c.slice(i, i + 2), 16);
  return `rgb(${[1, 3, 5].map((i) => Math.round(n(a, i) + (n(b, i) - n(a, i)) * t)).join(" ")})`;
}

/** Le paysage. `nuit` va de 0 (plein jour) à 1 (nuit) : le soleil se couche quand la lune se lève. */
function peindre(toile: HTMLCanvasElement, s: Scene, nuit: number) {
  const ctx = toile.getContext("2d")!;
  const c = Math.round(s.pas * devicePixelRatio);
  if (toile.width !== s.l * c || toile.height !== s.h * c) { toile.width = s.l * c; toile.height = s.h * c; }
  const carre = (x: number, y: number, h = 1) => ctx.fillRect(x * c, y * c, c, h * c);
  ctx.fillStyle = melanger("#fbfcfa", "#1a2542", nuit);
  ctx.fillRect(0, 0, toile.width, toile.height);
  ctx.globalAlpha = nuit;
  ctx.fillStyle = "#dfe6f5";
  for (let i = 1; i <= s.l * 0.4; i++) {
    const hasard = (n: number) => { const v = Math.sin(i * n) * 43758.5; return v - Math.floor(v); };
    carre(Math.floor(hasard(12.9898) * s.l), Math.floor(hasard(78.233) * (s.h - 12)));
  }
  ctx.globalAlpha = 1;
  const astre = (cx: number, cy: number, couleur: string, croissant: boolean) => {
    ctx.fillStyle = couleur;
    for (let x = -7; x <= 7; x++) for (let y = -7; y <= 7; y++) {
      if (x * x + y * y <= 42 && !(croissant && (x + 4) ** 2 + (y + 2) ** 2 <= 34)) carre(cx + x, Math.round(cy) + y);
    }
  };
  // La lune passe à droite du mot sur grand écran, au-dessus sur téléphone.
  const ax = Math.round(s.l * (s.l < 90 ? 0.82 : 0.92)), haut = s.l < 90 ? 8 : 10;
  if (nuit < 1) astre(ax, s.h - 8 + nuit * 16, "#f7c92e", false);
  if (nuit > 0) astre(ax, s.h + 6 - nuit * (s.h + 6 - haut), "#f3ecd2", true);
  const loin = melanger("#8fd0b0", "#2f6f6b", nuit), pres = melanger("#1d6b55", "#12403f", nuit);
  for (let x = 0; x < s.l; x++) {
    ctx.fillStyle = loin; carre(x, fond(s, x), s.h);
    ctx.fillStyle = pres; carre(x, devant(s, x), s.h);
  }
}

export function Affiche({ mot }: { mot: string }) {
  const { sombre } = useTheme();
  const cadre = useRef<HTMLDivElement>(null), toile = useRef<HTMLCanvasElement>(null);
  const [scene, setScene] = useState<Scene | null>(null);
  const [deplacees, setDeplacees] = useState(false);
  const lettres = [...enPixels(mot)];
  const nb = lettres.length;
  const corps = useRef<Corps[]>([]), noeuds = useRef<(HTMLSpanElement | null)[]>([]);
  const image = useRef(0), nuit = useRef(sombre ? 1 : 0), dernier = useRef(0);
  const prise = useRef<{ i: number; id: number; dx: number; dy: number; trace: [number, number, number][] } | null>(null);

  // La taille du pixel dépend de la largeur : 12 lettres doivent tenir sur un téléphone.
  useLayoutEffect(() => {
    const mesurer = () => {
      const largeur = cadre.current!.clientWidth;
      const etroit = largeur < 700;
      const l = etroit ? 74 : 96, h = etroit ? 40 : 34;
      setScene((s) => (s?.l === l && s.pas === largeur / l ? s : { l, h, pas: largeur / l }));
    };
    const vue = new ResizeObserver(mesurer);
    vue.observe(cadre.current!);
    mesurer();
    return () => vue.disconnect();
  }, []);

  const placer = (i: number) => {
    const c = corps.current[i], n = noeuds.current[i];
    if (c && n && scene) n.style.transform = `translate3d(${(c.x - 2.5) * scene.pas}px, ${(c.y - 3.5) * scene.pas}px, 0) rotate(${c.a}rad)`;
  };

  const avancer = (temps: number) => {
    const s = scene!, tous = corps.current;
    const dt = Math.min(0.032, (temps - dernier.current) / 1000 || 0.016);
    dernier.current = temps;
    let actif = false;
    for (let sous = 0; sous < 2; sous++) {
      const d = dt / 2;
      for (const c of tous) {
        if (c.etat === "libre") {
          c.vy += GRAVITE * d;
          c.x += c.vx * d; c.y += c.vy * d; c.a += c.va * d;
          if (c.x < RAYON) { c.x = RAYON; c.vx = Math.abs(c.vx) * REBOND; }
          if (c.x > s.l - RAYON) { c.x = s.l - RAYON; c.vx = -Math.abs(c.vx) * REBOND; }
          const bas = sol(s, Math.min(s.l - 1, Math.max(0, Math.round(c.x)))) - RAYON;
          if (c.y > bas) {
            c.y = bas;
            // La pente de la colline renvoie la lettre de côté.
            const pente = sol(s, c.x + 2) - sol(s, c.x - 2);
            if (Math.abs(c.vy) > 6) { c.vx += pente * c.vy * 0.06; c.vy = -c.vy * REBOND; } else c.vy = 0;
            c.vx *= 0.9; c.va = c.vx / RAYON * 0.7;
          }
        } else if (c.etat === "retour") {
          if (c.delai > 0) { c.delai -= d; continue; }
          // Ressort sans rebond : il part de la position et de la vitesse du moment.
          const k = 170, f = 2 * Math.sqrt(k);
          c.vx += (k * (c.x0 - c.x) - f * c.vx) * d; c.x += c.vx * d;
          c.vy += (k * (c.y0 - c.y) - f * c.vy) * d; c.y += c.vy * d;
          c.va += (-k * c.a - f * c.va) * d; c.a += c.va * d;
        }
      }
      // Une lettre lancée bouscule les autres.
      for (let i = 0; i < tous.length; i++) for (let j = i + 1; j < tous.length; j++) {
        const a = tous[i], b = tous[j];
        if (a.etat === "retour" || b.etat === "retour" || (a.etat === "place" && b.etat === "place")) continue;
        if (a.etat === "tenue" || b.etat === "tenue") continue;
        const dx = b.x - a.x, dy = b.y - a.y, dist = Math.hypot(dx, dy) || 0.01;
        if (dist >= RAYON * 2 - 0.4) continue;
        const nx = dx / dist, ny = dy / dist, choc = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
        for (const [c, sens] of [[a, -1], [b, 1]] as const) {
          if (c.etat === "place") {
            if (choc < 14) continue;
            c.etat = "libre";
          }
          const ecart = (RAYON * 2 - 0.4 - dist) / 2;
          c.x += nx * ecart * sens; c.y += ny * ecart * sens;
          if (choc > 0) { c.vx += nx * choc * 0.75 * sens; c.vy += ny * choc * 0.75 * sens; c.va += sens * choc * 0.05; }
        }
      }
    }
    tous.forEach((c, i) => {
      const calme = Math.hypot(c.vx, c.vy) < 0.8;
      if (c.etat === "retour") {
        if (c.delai <= 0 && calme && Math.hypot(c.x - c.x0, c.y - c.y0) < 0.05 && Math.abs(c.a) < 0.01) {
          Object.assign(c, { x: c.x0, y: c.y0, a: 0, vx: 0, vy: 0, va: 0, etat: "place" });
        } else actif = true;
      } else if (c.etat === "libre") {
        const pose = c.y >= sol(s, Math.min(s.l - 1, Math.max(0, Math.round(c.x)))) - RAYON - 0.3;
        if (!(calme && pose)) actif = true;
      }
      placer(i);
    });
    const but = sombre ? 1 : 0;
    if (nuit.current !== but) {
      nuit.current += (but - nuit.current) * Math.min(1, dt * 7);
      if (Math.abs(nuit.current - but) < 0.01) nuit.current = but;
      peindre(toile.current!, s, nuit.current);
      actif = actif || nuit.current !== but;
    }
    image.current = actif ? requestAnimationFrame(avancer) : 0;
  };
  const boucle = useRef(avancer);
  useLayoutEffect(() => { boucle.current = avancer; });
  const lancer = () => {
    cancelAnimationFrame(image.current);
    dernier.current = 0;
    image.current = requestAnimationFrame((t) => { dernier.current = t; boucle.current(t); });
  };

  // Un nouveau mot, ou une nouvelle largeur, remet toutes les lettres en place.
  useLayoutEffect(() => {
    if (!scene) return;
    const x0 = (scene.l - (nb * 6 - 1)) / 2 + 2.5, y0 = scene.l < 90 ? 20 : 10;
    corps.current = Array.from({ length: nb }, (_, i) =>
      ({ x: x0 + i * 6, y: y0, a: 0, vx: 0, vy: 0, va: 0, etat: "place", x0: x0 + i * 6, y0, delai: 0 }));
    corps.current.forEach((_, i) => placer(i));
    peindre(toile.current!, scene, nuit.current);
    setDeplacees(false);
  }, [scene, nb]);

  useEffect(() => {
    if (!scene) return;
    if (doux()) { nuit.current = sombre ? 1 : 0; peindre(toile.current!, scene, nuit.current); } else lancer();
  }, [sombre, scene]);
  useEffect(() => () => cancelAnimationFrame(image.current), []);

  const point = (e: PointerEvent) => {
    const r = cadre.current!.getBoundingClientRect();
    return [(e.clientX - r.left) / scene!.pas, (e.clientY - r.top) / scene!.pas] as const;
  };
  const attraper = (i: number) => (e: PointerEvent<HTMLSpanElement>) => {
    if (e.button || prise.current) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const [x, y] = point(e), c = corps.current[i];
    prise.current = { i, id: e.pointerId, dx: c.x - x, dy: c.y - y, trace: [[x, y, e.timeStamp]] };
    c.etat = "tenue";
    e.currentTarget.dataset.tenue = "";
    setDeplacees(true);
  };
  const deplacer = (e: PointerEvent) => {
    const p = prise.current;
    if (!p || p.id !== e.pointerId) return;
    const [x, y] = point(e), c = corps.current[p.i];
    c.x = x + p.dx; c.y = y + p.dy;
    p.trace = [...p.trace.filter((t) => e.timeStamp - t[2] < 90), [x, y, e.timeStamp]];
    placer(p.i);
  };
  const lacher = (e: PointerEvent<HTMLSpanElement>) => {
    const p = prise.current;
    if (!p || p.id !== e.pointerId) return;
    prise.current = null;
    delete e.currentTarget.dataset.tenue;
    const c = corps.current[p.i], s = scene!;
    if (doux()) {
      // Sans animation : la lettre se pose directement sur la colline.
      c.x = Math.min(s.l - RAYON, Math.max(RAYON, c.x)); c.y = sol(s, Math.round(c.x)) - RAYON; c.etat = "libre";
      return placer(p.i);
    }
    const [x1, y1, t1] = p.trace[0], [x2, y2] = p.trace.at(-1)!;
    const duree = Math.max(16, e.timeStamp - t1) / 1000;
    const borne = (v: number) => Math.max(-170, Math.min(170, v));
    c.vx = borne((x2 - x1) / duree); c.vy = borne((y2 - y1) / duree); c.va = c.vx / 14;
    c.etat = "libre";
    lancer();
  };
  const reinitialiser = () => {
    corps.current.forEach((c, i) => {
      c.a = Math.atan2(Math.sin(c.a), Math.cos(c.a)); // le chemin le plus court pour se redresser
      if (doux()) { Object.assign(c, { x: c.x0, y: c.y0, a: 0, vx: 0, vy: 0, va: 0, etat: "place" }); placer(i); }
      else if (c.etat !== "place") { c.etat = "retour"; c.delai = i * 0.025; }
    });
    setDeplacees(false);
    if (!doux()) lancer();
  };

  return (
    <>
    <div className="affiche" ref={cadre} style={{ aspectRatio: scene ? `${scene.l} / ${scene.h}` : undefined }}>
      <canvas ref={toile} aria-hidden="true" />
      <h1 className="invisible">{mot}</h1>
      {scene && lettres.map((l, i) => (
        <span key={i} ref={(n) => { noeuds.current[i] = n; }} className="lettre" aria-hidden="true"
          style={{ width: 5 * scene.pas, height: 7 * scene.pas }}
          onPointerDown={attraper(i)} onPointerMove={deplacer} onPointerUp={lacher} onPointerCancel={lacher}>
          <svg viewBox="0 0 5 7" fill={TEINTES[i % TEINTES.length]} shapeRendering="crispEdges">
            {LETTRES[l].split(" ").map((ligne, y) => [...ligne].map((b, x) =>
              b === "1" && <rect key={`${x}-${y}`} x={x} y={y} width="1.02" height="1.02" />))}
          </svg>
        </span>
      ))}
    </div>
    <div className="commandes">
      <p className="doux">Attrape une lettre et lance-la.</p>
      <button type="button" className="second" onClick={reinitialiser} disabled={!deplacees}>Réinitialiser</button>
    </div>
    </>
  );
}
