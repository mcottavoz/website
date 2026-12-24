package fr.cottavoz.contenu;

import java.util.Arrays;

/** Règles du Super Morpion. Un coup est un nombre : grille * 9 + case. Joueurs : 1 = X, 2 = O. */
final class Plateau {
    private static final int[][] LIGNES =
            {{0, 1, 2}, {3, 4, 5}, {6, 7, 8}, {0, 3, 6}, {1, 4, 7}, {2, 5, 8}, {0, 4, 8}, {2, 4, 6}};
    private final int[] cases = new int[81];
    private final int[] grilles = new int[9];
    private final int[] remplies = new int[9];
    private int suivante = -1;
    private int joueur = 1;
    private int gagnant;
    private boolean finie;

    /** Rejoue une partie depuis sa liste de coups, comme « 40,36,4 ». */
    static Plateau rejouer(String coups) {
        Plateau p = new Plateau();
        if (!coups.isEmpty()) for (String c : coups.split(",")) p.jouer(Integer.parseInt(c));
        return p;
    }

    boolean permis(int coup) {
        if (finie || coup < 0 || coup > 80 || cases[coup] != 0) return false;
        int g = coup / 9;
        return !terminee(g) && (suivante == -1 || suivante == g);
    }

    void jouer(int coup) {
        if (!permis(coup)) throw new IllegalArgumentException("Coup interdit : " + coup);
        int g = coup / 9;
        cases[coup] = joueur;
        remplies[g]++;
        grilles[g] = gagnantDe(cases, g * 9);
        gagnant = gagnantDe(grilles, 0);
        finie = gagnant != 0 || java.util.stream.IntStream.range(0, 9).allMatch(this::terminee);
        if (finie) return;
        suivante = terminee(coup % 9) ? -1 : coup % 9;
        joueur = 3 - joueur;
    }

    int joueur() {
        return joueur;
    }

    /** Null tant que la partie continue. */
    String resultat() {
        return !finie ? null : gagnant == 0 ? "nul" : gagnant == 1 ? "X" : "O";
    }

    private boolean terminee(int g) {
        return grilles[g] != 0 || remplies[g] == 9;
    }

    private static int gagnantDe(int[] t, int d) {
        return Arrays.stream(LIGNES)
                .filter(l -> t[d + l[0]] != 0 && t[d + l[0]] == t[d + l[1]] && t[d + l[1]] == t[d + l[2]])
                .mapToInt(l -> t[d + l[0]]).findFirst().orElse(0);
    }
}
