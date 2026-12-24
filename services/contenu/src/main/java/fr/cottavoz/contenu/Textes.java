package fr.cottavoz.contenu;

import org.springframework.http.HttpStatus;

final class Textes {
    private Textes() {}

    static String exiger(String texte, String champ, int max) {
        String propre = texte == null ? "" : texte.replace("\u0000", "").strip();
        if (propre.isEmpty()) throw new Erreur(HttpStatus.BAD_REQUEST, champ + " est vide.");
        if (propre.length() > max) {
            throw new Erreur(HttpStatus.BAD_REQUEST, champ + " dépasse " + max + " caractères.");
        }
        return propre;
    }
}
