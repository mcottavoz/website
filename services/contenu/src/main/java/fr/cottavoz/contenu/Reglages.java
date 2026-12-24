package fr.cottavoz.contenu;

import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties("site")
public record Reglages(String url, String databaseUrl, String authUrl) {}
