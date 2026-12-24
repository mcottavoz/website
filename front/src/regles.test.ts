import { expect, test } from "vitest";
import { annuler, coups, jouer, meilleurCoup, nouvelle, rejouer } from "./regles.ts";
import { enPixels } from "./police.ts";

test("la case jouée désigne la grille suivante", () => {
  const p = nouvelle();
  jouer(p, 4);
  expect(coups(p).every((c) => Math.floor(c / 9) === 4)).toBe(true);
});

test("jouer puis annuler rend la partie d'origine, et rejouer donne le même résultat", () => {
  for (let n = 0; n < 200; n++) {
    const p = nouvelle(), liste: number[] = [];
    while (!p.finie) {
      const possibles = coups(p), c = possibles[(n * 7 + liste.length * 13) % possibles.length];
      const image = JSON.stringify(p);
      annuler(p, jouer(p, c));
      expect(JSON.stringify(p)).toBe(image);
      jouer(p, c); liste.push(c);
    }
    expect(rejouer(liste)).toEqual(p);
  }
});

test("l'IA prend la partie quand elle peut la gagner", () => {
  const p = nouvelle();
  p.grilles = [1, 1, 0, 2, 2, 0, 0, 0, 0];
  p.cases[18] = p.cases[19] = 1;
  p.remplies[2] = 2;
  expect(meilleurCoup(p, "normal")).toBe(20);
});

test("un pseudo avec accents s'écrit sur l'affiche", () => {
  expect(enPixels("Zoé-42")).toBe("ZOE-42");
});
