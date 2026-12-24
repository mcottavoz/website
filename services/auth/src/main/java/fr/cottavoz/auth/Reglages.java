package fr.cottavoz.auth;

import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties("site")
public record Reglages(
        String url,
        String databaseUrl,
        String adminEmail,
        String cleMaitre,
        int bcryptCout,
        String mailMode,
        String brevoCle,
        String mailExpediteur) {

    public Reglages {
        if (cleMaitre == null || cleMaitre.length() < 32) {
            throw new IllegalArgumentException("CLE_MAITRE doit contenir au moins 32 caractères.");
        }
        if (bcryptCout < 10) {
            throw new IllegalArgumentException("BCRYPT_COUT doit valoir au moins 10.");
        }
    }

    boolean https() {
        return url.startsWith("https://");
    }
}
