package fr.cottavoz.contenu;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
class Sante {
    /** Ne touche pas à la base, pour ne pas la réveiller à chaque contrôle de Render. */
    @GetMapping("/sante")
    String sante() {
        return "ok";
    }
}
