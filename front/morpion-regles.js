// Règles et IA du Super Morpion, portées depuis la version Java (GameBoard et AIPlayer).
// Joueurs : 1 = X, 2 = O, 0 = vide. Un coup est un nombre : grille * 9 + case.
export const LIGNES = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];

export const nouvelle = () => ({
  cases: new Array(81).fill(0), grilles: new Array(9).fill(0), remplies: new Array(9).fill(0),
  suivante: -1, joueur: 1, gagnant: 0, finie: false,
});

const gagnantDe = (t, d) => {
  for (const [a, b, c] of LIGNES) if (t[d + a] && t[d + a] === t[d + b] && t[d + b] === t[d + c]) return t[d + a];
  return 0;
};
export const terminee = (p, g) => p.grilles[g] !== 0 || p.remplies[g] === 9;

export function coups(p) {
  if (p.finie) return [];
  const res = [];
  for (let g = 0; g < 9; g++) {
    if ((p.suivante !== -1 && p.suivante !== g) || terminee(p, g)) continue;
    for (let c = 0; c < 9; c++) if (!p.cases[g * 9 + c]) res.push(g * 9 + c);
  }
  return res;
}

/** Joue un coup et renvoie de quoi l'annuler. */
export function jouer(p, coup) {
  const g = Math.floor(coup / 9), c = coup % 9;
  const avant = [coup, p.grilles[g], p.suivante, p.joueur, p.gagnant, p.finie];
  p.cases[coup] = p.joueur;
  p.remplies[g]++;
  p.grilles[g] = gagnantDe(p.cases, g * 9);
  p.gagnant = gagnantDe(p.grilles, 0);
  if (p.gagnant || p.grilles.every((_, i) => terminee(p, i))) { p.finie = true; return avant; }
  p.suivante = terminee(p, c) ? -1 : c;
  p.joueur = 3 - p.joueur;
  return avant;
}
export function annuler(p, [coup, grille, suivante, joueur, gagnant, finie]) {
  const g = Math.floor(coup / 9);
  p.cases[coup] = 0;
  p.remplies[g]--;
  p.grilles[g] = grille;
  Object.assign(p, { suivante, joueur, gagnant, finie });
}

const POIDS = [2, 1, 2, 1, 3, 1, 2, 1, 2];
function noterLigne(a, b, c, ia, poids) {
  let moi = 0, lui = 0;
  for (const v of [a, b, c]) { if (v === ia) moi++; else if (v) lui++; }
  if (moi && lui) return 0;
  if (moi === 2) return 5 * poids;
  if (lui === 2) return -5 * poids;
  return (moi - lui) * poids;
}
function evaluer(p, ia) {
  if (p.gagnant) return p.gagnant === ia ? 1e6 : -1e6;
  let s = 0;
  for (const [a, b, c] of LIGNES) s += noterLigne(p.grilles[a], p.grilles[b], p.grilles[c], ia, 50);
  for (let g = 0; g < 9; g++) {
    if (p.grilles[g]) s += (p.grilles[g] === ia ? 30 : -30) * POIDS[g];
    else if (p.remplies[g] < 9) {
      for (const [a, b, c] of LIGNES) s += noterLigne(p.cases[g * 9 + a], p.cases[g * 9 + b], p.cases[g * 9 + c], ia, POIDS[g]);
    }
  }
  return s;
}
function minimax(p, profondeur, alpha, beta, ia) {
  if (p.finie || profondeur === 0) return evaluer(p, ia);
  const max = p.joueur === ia;
  let mieux = max ? -Infinity : Infinity;
  for (const coup of coups(p)) {
    const avant = jouer(p, coup);
    const s = minimax(p, profondeur - 1, alpha, beta, ia);
    annuler(p, avant);
    if (max) { mieux = Math.max(mieux, s); alpha = Math.max(alpha, s); }
    else { mieux = Math.min(mieux, s); beta = Math.min(beta, s); }
    if (beta <= alpha) break;
  }
  return mieux;
}
export function meilleurCoup(p, niveau) {
  const possibles = coups(p), n = possibles.length;
  const complet = n <= 9 ? 7 : n <= 18 ? 6 : n <= 36 ? 5 : 4; // les profondeurs de la version Java
  const profondeur = { facile: 1, normal: 3, difficile: complet }[niveau];
  const ia = p.joueur;
  let mieux = -Infinity, choix = possibles[0];
  for (const coup of possibles) {
    const avant = jouer(p, coup);
    const s = minimax(p, profondeur - 1, mieux, Infinity, ia);
    annuler(p, avant);
    if (s > mieux) { mieux = s; choix = coup; }
  }
  return choix;
}
