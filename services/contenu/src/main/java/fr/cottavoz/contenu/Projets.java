package fr.cottavoz.contenu;

import java.sql.Types;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** Lecture publique, modification réservée à l'admin (voir Securite). */
@RestController
@RequestMapping("/api/contenu/projets")
class Projets {
    private final JdbcClient base;

    Projets(JdbcClient base) {
        this.base = base;
    }

    record Projet(Long id, String titre, String resume, List<String> technos, String lien, String demo, Integer ordre) {}

    @GetMapping
    List<Projet> lister() {
        return base.sql("SELECT id, titre, resume, technos, lien, demo, ordre FROM contenu.projets ORDER BY ordre, id")
                .query((r, n) -> new Projet(r.getLong(1), r.getString(2), r.getString(3),
                        r.getString(4).isEmpty() ? List.of() : List.of(r.getString(4).split("\n")),
                        r.getString(5), r.getString(6), r.getInt(7)))
                .list();
    }

    @PostMapping
    ResponseEntity<?> ajouter(@RequestBody Projet p) {
        ecrire("INSERT INTO contenu.projets (titre, resume, technos, lien, demo, ordre) VALUES (?, ?, ?, ?, ?, ?)", p)
                .update();
        return ResponseEntity.status(HttpStatus.CREATED).build();
    }

    @PutMapping("/{id}")
    ResponseEntity<?> modifier(@PathVariable long id, @RequestBody Projet p) {
        int lignes = ecrire("""
                UPDATE contenu.projets SET titre = ?, resume = ?, technos = ?, lien = ?, demo = ?, ordre = ?
                WHERE id = ?""", p).param(7, id).update();
        if (lignes == 0) throw new Erreur(HttpStatus.NOT_FOUND, "Ce projet n'existe plus.");
        return ResponseEntity.noContent().build();
    }

    @DeleteMapping("/{id}")
    ResponseEntity<?> supprimer(@PathVariable long id) {
        base.sql("DELETE FROM contenu.projets WHERE id = ?").param(id).update();
        return ResponseEntity.noContent().build();
    }

    private JdbcClient.StatementSpec ecrire(String sql, Projet p) {
        List<String> technos = p.technos() == null ? List.of()
                : p.technos().stream().map(t -> t.replace('\n', ' ').strip()).filter(t -> !t.isEmpty()).toList();
        return base.sql(sql)
                .param(1, Textes.exiger(p.titre(), "Le titre", 80))
                .param(2, Textes.exiger(p.resume(), "Le résumé", 1000))
                .param(3, String.join("\n", technos.subList(0, Math.min(technos.size(), 12))))
                .param(4, lien(p.lien()), Types.VARCHAR)
                .param(5, lien(p.demo()), Types.VARCHAR)
                .param(6, p.ordre() == null ? 0 : p.ordre());
    }

    /** Seulement https:// ou une page du site : un lien javascript: serait dangereux. */
    private static String lien(String lien) {
        if (lien == null || lien.isBlank()) return null;
        String propre = lien.strip();
        if (propre.length() > 300 || !propre.matches("(https://|/(?![/\\\\]))\\S*")) {
            throw new Erreur(HttpStatus.BAD_REQUEST, "Un lien doit commencer par https:// ou par /.");
        }
        return propre;
    }
}
