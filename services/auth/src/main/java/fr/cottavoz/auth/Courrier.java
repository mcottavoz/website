package fr.cottavoz.auth;

import java.net.http.HttpClient;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.MediaType;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;

/** Envoi d'e-mails par l'API HTTP de Brevo : Render bloque le SMTP sur la formule gratuite. */
@Component
class Courrier {
    private static final Logger LOG = LoggerFactory.getLogger(Courrier.class);
    private final Reglages reglages;
    private final boolean journal;
    private final RestClient client;

    Courrier(Reglages reglages) {
        this.reglages = reglages;
        this.journal = "journal".equals(reglages.mailMode());
        if (journal && reglages.https()) {
            throw new IllegalStateException("MAIL_MODE=journal écrit des liens secrets dans les logs : interdit en ligne.");
        }
        var fabrique = new JdkClientHttpRequestFactory(
                HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(10)).build());
        fabrique.setReadTimeout(Duration.ofSeconds(20));
        this.client = RestClient.builder().requestFactory(fabrique).build();
    }

    boolean pret() {
        return journal || !(reglages.brevoCle().isBlank() || reglages.mailExpediteur().isBlank());
    }

    /** Envoi en arrière-plan : la durée de la réponse ne révèle pas si une adresse a un compte. */
    void envoyer(String adresse, String sujet, String texte) {
        Thread.ofVirtual().start(() -> {
            try {
                expedier(adresse, sujet, texte);
            } catch (Exception e) {
                LOG.error("E-mail non envoyé : {}", e.getMessage());
            }
        });
    }

    protected void expedier(String adresse, String sujet, String texte) {
        if (journal) {
            LOG.info("E-mail pour {} | {} | {}", adresse, sujet, texte.replace('\n', ' '));
            return;
        }
        client.post().uri("https://api.brevo.com/v3/smtp/email")
                .header("api-key", reglages.brevoCle().strip())
                .contentType(MediaType.APPLICATION_JSON)
                .body(Map.of(
                        "sender", Map.of("name", "Site de Maxime Cottavoz", "email", reglages.mailExpediteur().strip()),
                        "to", List.of(Map.of("email", adresse)),
                        "subject", sujet,
                        "textContent", texte))
                .retrieve().toBodilessEntity();
    }
}
