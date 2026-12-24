package fr.cottavoz.auth;

import jakarta.servlet.http.HttpServletRequest;
import java.net.URI;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtEncoder;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

@RestController
class AuthController {
    private final Comptes comptes;
    private final Sessions sessions;
    private final Cookies cookies;
    private final CleSignature cle;
    private final JwtEncoder encodeur;
    private final Reglages reglages;

    AuthController(Comptes comptes, Sessions sessions, Cookies cookies, CleSignature cle,
                   JwtEncoder encodeur, Reglages reglages) {
        this.comptes = comptes;
        this.sessions = sessions;
        this.cookies = cookies;
        this.cle = cle;
        this.encodeur = encodeur;
        this.reglages = reglages;
    }

    record Inscription(String nom, String email, String motDePasse) {}
    record Connexion(String email, String motDePasse) {}
    record Jeton(String jeton, String motDePasse) {}
    record Changement(String ancien, String nouveau) {}
    record Pseudo(String pseudo) {}
    record Profil(String nom, String email, String role, boolean pseudoAChoisir) {}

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

    /** Clés publiques, avec lesquelles les autres services vérifient les tokens. */
    @GetMapping("/api/auth/jwks.json")
    Map<String, Object> jwks() {
        return cle.cles().toPublicJWKSet().toJSONObject();
    }

    @PostMapping("/api/auth/inscription")
    ResponseEntity<?> inscrire(@RequestBody Inscription i, HttpServletRequest requete) {
        comptes.inscrire(i.nom(), i.email(), i.motDePasse(), ip(requete));
        return ResponseEntity.accepted().build();
    }

    @PostMapping("/api/auth/inscription/confirmer")
    ResponseEntity<?> confirmer(@RequestBody Jeton j) {
        comptes.confirmer(j.jeton());
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/api/auth/connexion")
    ResponseEntity<Profil> connecter(@RequestBody Connexion c, HttpServletRequest requete) {
        Compte compte = comptes.connecter(c.email(), c.motDePasse(), ip(requete));
        return ResponseEntity.ok()
                .headers(cookies.poser(Tokens.creer(encodeur, reglages, compte), sessions.ouvrir(compte.id())))
                .body(profil(compte));
    }

    @PostMapping("/api/auth/rafraichir")
    ResponseEntity<?> rafraichir(HttpServletRequest requete) {
        String jeton = Securite.cookie(requete, Cookies.SESSION);
        var renouvellement = jeton == null ? null : sessions.renouveler(jeton).orElse(null);
        var compte = renouvellement == null ? null : comptes.parId(renouvellement.compte()).orElse(null);
        if (compte == null) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).headers(cookies.effacer())
                    .body(Map.of("erreur", "Reconnecte-toi."));
        }
        if (renouvellement.jeton() == null) return ResponseEntity.noContent().build();
        return ResponseEntity.noContent()
                .headers(cookies.poser(Tokens.creer(encodeur, reglages, compte), renouvellement.jeton())).build();
    }

    @PostMapping("/api/auth/deconnexion")
    ResponseEntity<?> deconnecter(HttpServletRequest requete) {
        String jeton = Securite.cookie(requete, Cookies.SESSION);
        if (jeton != null) sessions.fermer(jeton);
        return ResponseEntity.noContent().headers(cookies.effacer()).build();
    }

    @GetMapping("/api/auth/moi")
    Profil moi(@AuthenticationPrincipal Jwt token) {
        return profil(comptes.parId(UUID.fromString(token.getSubject()))
                .orElseThrow(() -> new Erreur(HttpStatus.UNAUTHORIZED, "Compte introuvable.")));
    }

    @PostMapping("/api/auth/pseudo")
    ResponseEntity<Profil> changerPseudo(@AuthenticationPrincipal Jwt token, @RequestBody Pseudo p) {
        Compte compte = comptes.changerPseudo(UUID.fromString(token.getSubject()), p.pseudo());
        // Le token porte le pseudo : il est refait tout de suite.
        return ResponseEntity.ok().headers(cookies.poserAcces(Tokens.creer(encodeur, reglages, compte)))
                .body(profil(compte));
    }

    @PostMapping("/api/auth/mot-de-passe/oubli")
    ResponseEntity<?> oublier(@RequestBody Connexion c, HttpServletRequest requete) {
        comptes.oublier(c.email(), ip(requete));
        return ResponseEntity.accepted().build();
    }

    @PostMapping("/api/auth/mot-de-passe/reinitialiser")
    ResponseEntity<?> reinitialiser(@RequestBody Jeton j) {
        comptes.reinitialiser(j.jeton(), j.motDePasse());
        return ResponseEntity.noContent().headers(cookies.effacer()).build();
    }

    @PostMapping("/api/auth/mot-de-passe")
    ResponseEntity<?> changer(@AuthenticationPrincipal Jwt token, @RequestBody Changement c) {
        comptes.changerMotDePasse(UUID.fromString(token.getSubject()), c.ancien(), c.nouveau());
        return ResponseEntity.noContent().headers(cookies.effacer()).build();
    }

    @PostMapping("/api/auth/compte/supprimer")
    ResponseEntity<?> supprimer(@AuthenticationPrincipal Jwt token, @RequestBody Connexion c) {
        comptes.supprimer(UUID.fromString(token.getSubject()), c.motDePasse());
        return ResponseEntity.noContent().headers(cookies.effacer()).build();
    }

    private Profil profil(Compte compte) {
        return new Profil(compte.nom(), compte.email(), compte.role(reglages), compte.pseudoCle() == null);
    }

    /**
     * Adresse annoncée par le proxy de Render. Elle peut être falsifiée en appelant le service
     * directement : les limites par compte et le total quotidien ne reposent donc pas sur elle.
     */
    private static String ip(HttpServletRequest requete) {
        String transmise = requete.getHeader("X-Forwarded-For");
        String ip = transmise == null ? requete.getRemoteAddr() : transmise.split(",")[0].strip();
        return ip.length() > 45 ? ip.substring(0, 45) : ip;
    }
}
