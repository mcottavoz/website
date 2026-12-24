package fr.cottavoz.contenu;

import java.net.URI;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
class Sante {
    private final Reglages reglages;

    Sante(Reglages reglages) {
        this.reglages = reglages;
    }

    /** L'adresse nue du service renvoie vers le site. */
    @GetMapping("/")
    ResponseEntity<?> accueil() {
        return ResponseEntity.status(HttpStatus.FOUND).location(URI.create(reglages.url())).build();
    }

    /** Ne touche pas à la base, pour ne pas la réveiller à chaque contrôle de Render. */
    @GetMapping("/sante")
    String sante() {
        return "ok";
    }
}
