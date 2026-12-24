package fr.cottavoz.contenu;

import java.time.Duration;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

/**
 * Bilan personnel au Super Morpion. La partie se joue dans le navigateur, qui pourrait mentir :
 * chacun ne voit donc que son propre bilan, il n'y a pas de classement.
 */
@RestController
class Parties {
    private final JdbcClient base;
    private final Limiteur limiteur;
    private final Matchs matchs;

    Parties(JdbcClient base, Limiteur limiteur, Matchs matchs) {
        this.base = base;
        this.limiteur = limiteur;
        this.matchs = matchs;
    }

    record Partie(String resultat, String niveau) {}

    @GetMapping("/api/contenu/parties")
    Map<String, Long> bilan(@AuthenticationPrincipal Jwt token) {
        return base.sql("SELECT resultat, count(*) FROM contenu.parties WHERE compte = ? GROUP BY resultat")
                .param(UUID.fromString(token.getSubject()))
                .query((r, n) -> Map.entry(r.getString(1), r.getLong(2))).list().stream()
                .collect(Collectors.toMap(Map.Entry::getKey, Map.Entry::getValue));
    }

    @PostMapping("/api/contenu/parties")
    ResponseEntity<?> enregistrer(@RequestBody Partie p, @AuthenticationPrincipal Jwt token) {
        if (p.resultat() == null || !Set.of("gagne", "perdu", "nul").contains(p.resultat())
                || p.niveau() == null || !Set.of("facile", "normal", "difficile").contains(p.niveau())) {
            throw new Erreur(HttpStatus.BAD_REQUEST, "Partie invalide.");
        }
        limiteur.compter("partie:" + token.getSubject(), 30, Duration.ofHours(1));
        base.sql("INSERT INTO contenu.parties (compte, resultat, niveau) VALUES (?, ?, ?)")
                .param(UUID.fromString(token.getSubject())).param(p.resultat()).param(p.niveau()).update();
        return ResponseEntity.status(HttpStatus.CREATED).build();
    }

    /** Appelé avant la suppression d'un compte : efface ce qui lui est rattaché ici. */
    @DeleteMapping("/api/contenu/moi")
    @Transactional
    public ResponseEntity<?> oublier(@AuthenticationPrincipal Jwt token) {
        UUID compte = UUID.fromString(token.getSubject());
        matchs.quitter(compte);
        base.sql("DELETE FROM contenu.parties WHERE compte = ?").param(compte).update();
        base.sql("UPDATE contenu.pixels SET auteur = NULL WHERE auteur = ?").param(compte).update();
        return ResponseEntity.noContent().build();
    }
}
