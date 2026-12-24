import { useEffect } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Link, Navigate, NavLink, Route, Routes, useLocation } from "react-router";
import { Accueil } from "./pages/Accueil.tsx";
import { Admin } from "./pages/Admin.tsx";
import { APropos } from "./pages/APropos.tsx";
import { Compte } from "./pages/Compte.tsx";
import { Morpion } from "./pages/Morpion.tsx";
import { PageMur } from "./pages/PageMur.tsx";
import { PartieADeux } from "./pages/PartieADeux.tsx";
import { FournirSession, useSession } from "./session.tsx";
import { useTheme } from "./theme.ts";
import "./style.css";

const TITRES: Record<string, string> = { "/morpion": "Super Morpion", "/mur": "Le mur", "/compte": "Compte", "/a-propos": "À propos", "/admin": "Gérer le site" };

function Barre() {
  const { profil } = useSession();
  const { sombre, basculer } = useTheme();
  return (
    <header className="barre">
      <nav aria-label="Principale">
        <Link className="marque" to="/" translate="no">mcottavoz</Link>
        <NavLink to="/morpion">Morpion</NavLink>
        <NavLink to="/mur">Mur</NavLink>
        <NavLink to="/compte" className="mon-compte" translate="no">
          {profil && !profil.pseudoAChoisir ? <><span className="large-ecran">{profil.nom}</span><span className="petit-ecran">Compte</span></> : "Compte"}
        </NavLink>
        <button type="button" className="theme" onClick={basculer} aria-label={sombre ? "Passer au thème clair" : "Passer au thème sombre"}>
          <svg viewBox="0 0 9 9" fill="currentColor" shapeRendering="crispEdges" aria-hidden="true">
            {sombre ? <path d="M4 0h1v1H4zM4 8h1v1H4zM0 4h1v1H0zM8 4h1v1H8zM1 1h1v1H1zM7 1h1v1H7zM1 7h1v1H1zM7 7h1v1H7zM3 2h3v1h1v3H6v1H3V6H2V3h1z" />
              : <path d="M3 0h2v1H4v1H3v3h1v1h1v1h3V6h1v2H8v1H3V8H2V7H1V6H0V3h1V2h1V1h1z" />}
          </svg>
        </button>
      </nav>
    </header>
  );
}

function Site() {
  const { pathname } = useLocation();
  const { profil } = useSession();
  useEffect(() => {
    scrollTo(0, 0);
    const titre = TITRES[pathname] ?? (pathname.startsWith("/morpion/") ? "Partie de Super Morpion" : null);
    document.title = titre ? `${titre} | mcottavoz` : "mcottavoz";
  }, [pathname]);
  // Les adresses de l'ancienne version, comme /mur.html, mènent aux nouvelles pages.
  if (pathname.endsWith(".html")) {
    return <Navigate to={{ pathname: pathname.replace(/(index)?\.html$/, ""), search: location.search, hash: location.hash }} replace />;
  }
  return (
    <>
      <a className="passer" href="#contenu">Aller au contenu</a>
      <Barre />
      {profil?.pseudoAChoisir && pathname !== "/compte" && <p className="bandeau"><Link to="/compte">Choisis ton pseudo</Link> pour jouer contre tes potes.</p>}
      <Routes>
        <Route path="/" element={<Accueil />} />
        <Route path="/morpion" element={<Morpion />} />
        <Route path="/morpion/:id" element={<PartieADeux key={pathname} />} />
        <Route path="/mur" element={<PageMur />} />
        <Route path="/compte" element={<Compte />} />
        <Route path="/a-propos" element={<APropos />} />
        <Route path="/admin" element={<Admin />} />
        <Route path="*" element={<main id="contenu" className="page etroite"><h1>Page introuvable</h1><Link to="/">Retour à l'accueil</Link></main>} />
      </Routes>
      <footer><Link to="/a-propos">À propos</Link> <a href="https://github.com/mcottavoz" rel="me noopener">GitHub</a></footer>
    </>
  );
}

createRoot(document.getElementById("racine")!).render(
  <BrowserRouter><FournirSession><Site /></FournirSession></BrowserRouter>,
);
