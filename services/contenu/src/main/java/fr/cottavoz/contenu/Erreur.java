package fr.cottavoz.contenu;

import java.util.Map;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataAccessException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.transaction.TransactionException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;

/** Une erreur prévue, avec un message que le visiteur peut lire. */
class Erreur extends RuntimeException {
    final HttpStatus statut;

    Erreur(HttpStatus statut, String message) {
        super(message, null, false, false);
        this.statut = statut;
    }

    @RestControllerAdvice
    static class Reponses {
        @ExceptionHandler
        ResponseEntity<?> prevue(Erreur e) {
            return repondre(e.statut, e.getMessage());
        }

        @ExceptionHandler
        ResponseEntity<?> illisible(HttpMessageNotReadableException e) {
            return repondre(HttpStatus.BAD_REQUEST, "Requête illisible.");
        }

        @ExceptionHandler({DataAccessException.class, TransactionException.class})
        ResponseEntity<?> base(Exception e) {
            LoggerFactory.getLogger(Erreur.class).error("Erreur de base de données", e);
            return repondre(HttpStatus.SERVICE_UNAVAILABLE, "La base ne répond pas pour l'instant. Réessaie dans un moment.");
        }

        private static ResponseEntity<?> repondre(HttpStatus statut, String message) {
            return ResponseEntity.status(statut).body(Map.of("erreur", message));
        }
    }
}
