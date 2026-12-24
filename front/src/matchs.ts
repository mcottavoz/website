export type Joueur = { pseudo: string; elo: number; gain: number | null };
export type Match = {
  id: string; etat: "attente" | "encours" | "finie"; createur: string; aMoi: boolean;
  x: Joueur | null; o: Joueur | null; moi: "X" | "O" | null; coups: number[];
  resultat: "X" | "O" | "nul" | null; fin: "jeu" | "abandon" | "temps" | null; reclamable: boolean; joueLe: string;
};
export type Rang = { pseudo: string; elo: number; parties: number };
export const auTourDe = (m: Match) => (m.coups.length % 2 ? "O" : "X");
export const aMoiDeJouer = (m: Match) => m.etat === "encours" && m.moi === auTourDe(m);
export const adversaire = (m: Match) => (m.moi === "X" ? m.o : m.x);
