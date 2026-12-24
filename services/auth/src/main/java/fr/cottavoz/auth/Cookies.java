package fr.cottavoz.auth;

import java.time.Duration;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseCookie;
import org.springframework.stereotype.Component;

/** Les deux cookies de connexion, illisibles depuis le JavaScript de la page. */
@Component
class Cookies {
    static final String ACCES = "acces";
    static final String SESSION = "session";
    private final boolean https;

    Cookies(Reglages reglages) {
        https = reglages.https();
    }

    HttpHeaders poser(String acces, String session) {
        return entetes(acces, Tokens.DUREE_ACCES, session, Sessions.DUREE);
    }

    /** Remplace le seul token d'accès, sans toucher à la session. */
    HttpHeaders poserAcces(String acces) {
        HttpHeaders entetes = new HttpHeaders();
        entetes.add(HttpHeaders.SET_COOKIE, cookie(ACCES, acces, "/api", Tokens.DUREE_ACCES));
        return entetes;
    }

    HttpHeaders effacer() {
        return entetes("", Duration.ZERO, "", Duration.ZERO);
    }

    private HttpHeaders entetes(String acces, Duration dureeAcces, String session, Duration dureeSession) {
        HttpHeaders entetes = new HttpHeaders();
        entetes.add(HttpHeaders.SET_COOKIE, cookie(ACCES, acces, "/api", dureeAcces));
        entetes.add(HttpHeaders.SET_COOKIE, cookie(SESSION, session, "/api/auth", dureeSession));
        return entetes;
    }

    private String cookie(String nom, String valeur, String chemin, Duration duree) {
        return ResponseCookie.from(nom, valeur).httpOnly(true).secure(https).sameSite("Strict")
                .path(chemin).maxAge(duree).build().toString();
    }
}
