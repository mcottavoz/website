package fr.cottavoz.contenu;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.Set;
import org.springframework.web.filter.OncePerRequestFilter;

/**
 * Protection CSRF : une requête qui modifie quelque chose doit venir d'une page du site.
 * Le navigateur pose lui-même l'en-tête Origin, une autre page ne peut pas le falsifier.
 */
class FiltreOrigine extends OncePerRequestFilter {
    private static final Set<String> LECTURE = Set.of("GET", "HEAD", "OPTIONS");
    private final String origine;

    FiltreOrigine(String origine) {
        this.origine = origine;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest requete, HttpServletResponse reponse, FilterChain suite)
            throws ServletException, IOException {
        if (!LECTURE.contains(requete.getMethod()) && !origine.equals(requete.getHeader("Origin"))) {
            reponse.setStatus(HttpServletResponse.SC_FORBIDDEN);
            reponse.setContentType("application/json;charset=UTF-8");
            reponse.getWriter().write("{\"erreur\":\"Requête refusée : elle ne vient pas du site.\"}");
            return;
        }
        suite.doFilter(requete, reponse);
    }
}
