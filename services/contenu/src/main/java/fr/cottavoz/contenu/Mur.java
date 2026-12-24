package fr.cottavoz.contenu;

import java.time.Duration;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** Mur de pixels partagé : tout le monde le voit, il faut un compte pour dessiner. */
@RestController
@RequestMapping("/api/contenu/mur")
class Mur {
    private static final int LARGEUR = 48;
    private static final int HAUTEUR = 32;
    private static final int COULEURS = 12;
    private final JdbcTemplate base;
    private final Limiteur limiteur;

    Mur(JdbcTemplate base, Limiteur limiteur) {
        this.base = base;
        this.limiteur = limiteur;
    }

    record Trait(int couleur, List<int[]> cases) {}

    /** Une lettre hexadécimale par case, ligne par ligne. */
    @GetMapping
    Map<String, String> lire() {
        char[] grille = new char[LARGEUR * HAUTEUR];
        Arrays.fill(grille, '0');
        base.query("SELECT x, y, couleur FROM contenu.pixels", r -> {
            grille[r.getInt(2) * LARGEUR + r.getInt(1)] = Character.forDigit(r.getInt(3), 16);
        });
        return Map.of("grille", new String(grille));
    }

    @PostMapping
    @Transactional
    public ResponseEntity<?> dessiner(@RequestBody Trait trait, @AuthenticationPrincipal Jwt token) {
        List<int[]> cases = trait.cases();
        if (trait.couleur() < 0 || trait.couleur() >= COULEURS || cases == null || cases.isEmpty() || cases.size() > 64
                || cases.stream().anyMatch(c -> c == null || c.length != 2
                || c[0] < 0 || c[0] >= LARGEUR || c[1] < 0 || c[1] >= HAUTEUR)) {
            throw new Erreur(HttpStatus.BAD_REQUEST, "Pixels invalides.");
        }
        limiteur.compter("mur:" + token.getSubject(), 40, Duration.ofSeconds(10));
        UUID auteur = UUID.fromString(token.getSubject());
        // Triées : deux envois simultanés verrouillent les lignes dans le même ordre.
        List<Object[]> lignes = cases.stream().mapToInt(c -> c[1] * LARGEUR + c[0]).distinct().sorted()
                .mapToObj(i -> new Object[] {i % LARGEUR, i / LARGEUR, trait.couleur(), auteur}).toList();
        base.batchUpdate("""
                INSERT INTO contenu.pixels (x, y, couleur, auteur) VALUES (?, ?, ?, ?)
                ON CONFLICT (x, y) DO UPDATE SET couleur = EXCLUDED.couleur, auteur = EXCLUDED.auteur""", lignes);
        return ResponseEntity.noContent().build();
    }

    @DeleteMapping
    ResponseEntity<?> effacer() {
        base.update("DELETE FROM contenu.pixels");
        return ResponseEntity.noContent().build();
    }
}
