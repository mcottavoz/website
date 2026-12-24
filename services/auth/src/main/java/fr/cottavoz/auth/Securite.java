package fr.cottavoz.auth;

import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import java.util.Set;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.config.Customizer;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.access.intercept.AuthorizationFilter;

@Configuration
class Securite {
    static final Set<String> PROTEGEES =
            Set.of("/api/auth/moi", "/api/auth/pseudo", "/api/auth/mot-de-passe",
                    "/api/auth/compte/supprimer");

    @Bean
    SecurityFilterChain chaine(HttpSecurity http, Reglages reglages, JwtDecoder decodeur) throws Exception {
        return http
                // Pas de jeton CSRF : cookies SameSite=Strict et contrôle de l'en-tête Origin.
                .csrf(c -> c.disable())
                .addFilterBefore(new FiltreOrigine(reglages.url()), AuthorizationFilter.class)
                .sessionManagement(s -> s.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .authorizeHttpRequests(r -> r
                        .requestMatchers(PROTEGEES.toArray(String[]::new)).authenticated()
                        .anyRequest().permitAll())
                .oauth2ResourceServer(o -> o
                        .bearerTokenResolver(Securite::lireToken)
                        .jwt(Customizer.withDefaults()))
                .build();
    }

    /** Le token d'accès est lu dans son cookie, et seulement là où il sert. */
    private static String lireToken(HttpServletRequest requete) {
        return PROTEGEES.contains(requete.getRequestURI()) ? cookie(requete, Cookies.ACCES) : null;
    }

    static String cookie(HttpServletRequest requete, String nom) {
        if (requete.getCookies() != null) {
            for (Cookie c : requete.getCookies()) {
                if (c.getName().equals(nom) && !c.getValue().isEmpty()) return c.getValue();
            }
        }
        return null;
    }

    @Bean
    PasswordEncoder encodeur(Reglages reglages) {
        return new BCryptPasswordEncoder(reglages.bcryptCout());
    }
}
