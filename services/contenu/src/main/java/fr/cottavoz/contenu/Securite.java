package fr.cottavoz.contenu;

import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import java.util.List;
import java.util.Set;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.oauth2.core.DelegatingOAuth2TokenValidator;
import org.springframework.security.oauth2.jose.jws.SignatureAlgorithm;
import org.springframework.security.oauth2.jwt.JwtAudienceValidator;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.JwtValidators;
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.access.intercept.AuthorizationFilter;

/** Ce service ne connaît aucun mot de passe : il vérifie les tokens signés par le service auth. */
@Configuration
class Securite {

    @Bean
    SecurityFilterChain chaine(HttpSecurity http, Reglages reglages) throws Exception {
        return http
                // Pas de jeton CSRF : cookies SameSite=Strict et contrôle de l'en-tête Origin.
                .csrf(c -> c.disable())
                .addFilterBefore(new FiltreOrigine(reglages.url()), AuthorizationFilter.class)
                .sessionManagement(s -> s.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .authorizeHttpRequests(r -> r
                        .requestMatchers("/", "/sante", "/error").permitAll()
                        .requestMatchers(HttpMethod.GET, "/api/contenu/projets", "/api/contenu/mur",
                                "/api/contenu/classement").permitAll()
                        .requestMatchers(HttpMethod.POST, "/api/contenu/messages").permitAll()
                        .requestMatchers(HttpMethod.POST, "/api/contenu/mur").authenticated()
                        .requestMatchers("/api/contenu/parties", "/api/contenu/moi", "/api/contenu/matchs",
                                "/api/contenu/matchs/**").authenticated()
                        // Tout le reste, y compris une route oubliée, est réservé à l'admin.
                        .anyRequest().hasRole("ADMIN"))
                .oauth2ResourceServer(o -> o
                        .bearerTokenResolver(Securite::lireToken)
                        .jwt(j -> j.jwtAuthenticationConverter(token -> new JwtAuthenticationToken(token,
                                List.of(new SimpleGrantedAuthority("ROLE_" + token.getClaimAsString("role")))))))
                .build();
    }

    private static String lireToken(HttpServletRequest requete) {
        // Les pages publiques restent lisibles même avec un token périmé.
        if (requete.getMethod().equals("GET") && Set.of("/api/contenu/projets", "/api/contenu/mur",
                "/api/contenu/classement").contains(requete.getRequestURI())) return null;
        if (requete.getRequestURI().equals("/api/contenu/messages") && requete.getMethod().equals("POST")) return null;
        if (requete.getCookies() == null) return null;
        for (Cookie c : requete.getCookies()) {
            if (c.getName().equals("acces") && !c.getValue().isEmpty()) return c.getValue();
        }
        return null;
    }

    @Bean
    JwtDecoder decodeurJwt(Reglages reglages) {
        // Les clés publiques sont lues au premier token, puis gardées en mémoire.
        NimbusJwtDecoder decodeur = NimbusJwtDecoder.withJwkSetUri(reglages.authUrl() + "/api/auth/jwks.json")
                .jwsAlgorithm(SignatureAlgorithm.ES256).build();
        decodeur.setJwtValidator(new DelegatingOAuth2TokenValidator<>(
                JwtValidators.createDefaultWithIssuer(reglages.url()), new JwtAudienceValidator("site")));
        return decodeur;
    }
}
