package fr.cottavoz.auth;

import com.nimbusds.jose.JWSAlgorithm;
import com.nimbusds.jose.jwk.source.JWKSource;
import com.nimbusds.jose.proc.JWSVerificationKeySelector;
import com.nimbusds.jose.proc.SecurityContext;
import com.nimbusds.jwt.proc.DefaultJWTProcessor;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.oauth2.core.DelegatingOAuth2TokenValidator;
import org.springframework.security.oauth2.jose.jws.SignatureAlgorithm;
import org.springframework.security.oauth2.jwt.JwsHeader;
import org.springframework.security.oauth2.jwt.JwtAudienceValidator;
import org.springframework.security.oauth2.jwt.JwtClaimsSet;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.JwtEncoder;
import org.springframework.security.oauth2.jwt.JwtEncoderParameters;
import org.springframework.security.oauth2.jwt.JwtValidators;
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder;
import org.springframework.security.oauth2.jwt.NimbusJwtEncoder;

/** Tokens d'accès : des JWT signés en ES256, valables 15 minutes. */
@Configuration
class Tokens {
    static final Duration DUREE_ACCES = Duration.ofMinutes(15);
    static final String AUDIENCE = "site";

    @Bean
    JWKSource<SecurityContext> source(CleSignature cle) {
        return (selecteur, contexte) -> selecteur.select(cle.cles());
    }

    @Bean
    JwtEncoder encodeurJwt(JWKSource<SecurityContext> source) {
        return new NimbusJwtEncoder(source);
    }

    @Bean
    JwtDecoder decodeurJwt(JWKSource<SecurityContext> source, Reglages reglages) {
        DefaultJWTProcessor<SecurityContext> traitement = new DefaultJWTProcessor<>();
        traitement.setJWSKeySelector(new JWSVerificationKeySelector<>(JWSAlgorithm.ES256, source));
        // Les dates sont contrôlées par le validateur de Spring, juste en dessous.
        traitement.setJWTClaimsSetVerifier((claims, contexte) -> {});
        NimbusJwtDecoder decodeur = new NimbusJwtDecoder(traitement);
        decodeur.setJwtValidator(new DelegatingOAuth2TokenValidator<>(
                JwtValidators.createDefaultWithIssuer(reglages.url()), new JwtAudienceValidator(AUDIENCE)));
        return decodeur;
    }

    static String creer(JwtEncoder encodeur, Reglages reglages, Compte compte) {
        Instant maintenant = Instant.now();
        JwtClaimsSet.Builder claims = JwtClaimsSet.builder()
                .issuer(reglages.url())
                .audience(List.of(AUDIENCE))
                .subject(compte.id().toString())
                .issuedAt(maintenant)
                .expiresAt(maintenant.plus(DUREE_ACCES))
                .claim("role", compte.role(reglages));
        if (compte.pseudoCle() != null) claims.claim("pseudo", compte.nom());
        return encodeur.encode(JwtEncoderParameters.from(
                JwsHeader.with(SignatureAlgorithm.ES256).build(), claims.build())).getTokenValue();
    }
}
