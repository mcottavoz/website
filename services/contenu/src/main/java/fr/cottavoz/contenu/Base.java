package fr.cottavoz.contenu;

import com.zaxxer.hikari.HikariDataSource;
import java.net.URI;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import javax.sql.DataSource;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/** Connexion à Postgres depuis une URL du type postgresql://utilisateur:motdepasse@hote/base. */
@Configuration
class Base {

    @Bean
    DataSource dataSource(Reglages reglages) {
        URI uri = URI.create(reglages.databaseUrl());
        String[] identifiants = uri.getRawUserInfo().split(":", 2);
        String jdbc = "jdbc:postgresql://" + uri.getHost() + ":" + (uri.getPort() < 0 ? 5432 : uri.getPort())
                + uri.getRawPath() + "?ApplicationName=contenu";
        if (uri.getQuery() != null && uri.getQuery().contains("sslmode=")) {
            // Exige le chiffrement et vérifie que le certificat est bien celui de l'hôte.
            jdbc += "&sslmode=verify-full&sslfactory=org.postgresql.ssl.DefaultJavaSSLFactory";
        }
        HikariDataSource source = new HikariDataSource();
        source.setJdbcUrl(jdbc);
        source.setUsername(decoder(identifiants[0]));
        source.setPassword(identifiants.length > 1 ? decoder(identifiants[1]) : "");
        source.setMaximumPoolSize(4);
        // Aucune connexion gardée au repos : la base Neon peut se mettre en veille.
        source.setMinimumIdle(0);
        source.setIdleTimeout(60_000);
        source.setConnectionTimeout(20_000);
        // Le pooler de Neon ne garde pas les requêtes préparées d'une transaction à l'autre.
        source.addDataSourceProperty("prepareThreshold", "0");
        return source;
    }

    private static String decoder(String texte) {
        return URLDecoder.decode(texte.replace("+", "%2B"), StandardCharsets.UTF_8);
    }
}
