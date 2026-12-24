package fr.cottavoz.contenu;

import jakarta.servlet.http.HttpServletRequest;
import java.time.Duration;
import java.time.OffsetDateTime;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** Formulaire de contact : tout le monde écrit, seul l'admin lit. */
@RestController
@RequestMapping("/api/contenu/messages")
class Messages {
    private final JdbcClient base;
    private final Limiteur limiteur;

    Messages(JdbcClient base, Limiteur limiteur) {
        this.base = base;
        this.limiteur = limiteur;
    }

    /** {@code site} est un champ caché : seul un robot le remplit. */
    record Envoi(String nom, String email, String message, String site) {}
    record Message(long id, String nom, String email, String message, boolean lu, OffsetDateTime recuLe) {}

    @PostMapping
    ResponseEntity<?> envoyer(@RequestBody Envoi e, HttpServletRequest requete) {
        String nom = Textes.exiger(e.nom(), "Le nom", 80);
        String email = Textes.exiger(e.email(), "L'adresse e-mail", 254);
        String message = Textes.exiger(e.message(), "Le message", 4000);
        if (!email.matches("[^\\s@<>\"]+@[^\\s@<>\"]+\\.[^\\s@<>\"]+")) {
            throw new Erreur(HttpStatus.BAD_REQUEST, "Cette adresse e-mail n'est pas valide.");
        }
        if (e.site() != null && !e.site().isEmpty()) return ResponseEntity.accepted().build();
        String transmise = requete.getHeader("X-Forwarded-For");
        String ip = transmise == null ? requete.getRemoteAddr() : transmise.split(",")[0].strip();
        limiteur.compter("message:" + ip, 5, Duration.ofHours(1));
        limiteur.compter("messages", 100, Duration.ofDays(1));
        base.sql("INSERT INTO contenu.messages (nom, email, message) VALUES (?, ?, ?)")
                .param(nom).param(email).param(message).update();
        return ResponseEntity.accepted().build();
    }

    @GetMapping
    List<Message> lister() {
        return base.sql("SELECT id, nom, email, message, lu, recu_le FROM contenu.messages ORDER BY id DESC LIMIT 200")
                .query((r, n) -> new Message(r.getLong(1), r.getString(2), r.getString(3), r.getString(4),
                        r.getBoolean(5), r.getObject(6, OffsetDateTime.class)))
                .list();
    }

    @PostMapping("/{id}/lu")
    ResponseEntity<?> marquerLu(@PathVariable long id) {
        base.sql("UPDATE contenu.messages SET lu = true WHERE id = ?").param(id).update();
        return ResponseEntity.noContent().build();
    }

    @DeleteMapping("/{id}")
    ResponseEntity<?> supprimer(@PathVariable long id) {
        base.sql("DELETE FROM contenu.messages WHERE id = ?").param(id).update();
        return ResponseEntity.noContent().build();
    }
}
