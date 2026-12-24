package fr.cottavoz.contenu;

import static org.assertj.core.api.Assertions.assertThat;

import com.nimbusds.jose.JWSAlgorithm;
import com.nimbusds.jose.JWSHeader;
import com.nimbusds.jose.crypto.ECDSASigner;
import com.nimbusds.jose.jwk.Curve;
import com.nimbusds.jose.jwk.ECKey;
import com.nimbusds.jose.jwk.JWKSet;
import com.nimbusds.jose.jwk.gen.ECKeyGenerator;
import com.nimbusds.jwt.JWTClaimsSet;
import com.nimbusds.jwt.SignedJWT;
import com.sun.net.httpserver.HttpServer;
import java.net.InetSocketAddress;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.Date;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class ContenuTest {
    static final String SITE = "http://localhost:8080";
    static ECKey cle;

    /** Un faux service auth, qui ne publie que la clé publique. */
    @DynamicPropertySource
    static void fauxAuth(DynamicPropertyRegistry registre) throws Exception {
        cle = new ECKeyGenerator(Curve.P_256).keyID("test").generate();
        byte[] jwks = new JWKSet(cle).toString(true).getBytes(StandardCharsets.UTF_8);
        HttpServer serveur = HttpServer.create(new InetSocketAddress("localhost", 0), 0);
        serveur.createContext("/api/auth/jwks.json", e -> {
            e.getResponseHeaders().add("Content-Type", "application/json");
            e.sendResponseHeaders(200, jwks.length);
            e.getResponseBody().write(jwks);
            e.close();
        });
        serveur.start();
        registre.add("site.auth-url", () -> "http://localhost:" + serveur.getAddress().getPort());
    }

    @Value("${local.server.port}") int port;
    @Autowired JdbcClient base;
    final HttpClient client = HttpClient.newHttpClient();

    static String token(ECKey signature, String role, String emetteur, String audience, int minutes) throws Exception {
        SignedJWT jwt = new SignedJWT(new JWSHeader.Builder(JWSAlgorithm.ES256).keyID("test").build(),
                new JWTClaimsSet.Builder().subject(UUID.randomUUID().toString()).issuer(emetteur).audience(audience)
                        .issueTime(Date.from(Instant.now().minusSeconds(7200)))
                        .expirationTime(Date.from(Instant.now().plusSeconds(minutes * 60L))).claim("role", role).build());
        jwt.sign(new ECDSASigner(signature));
        return jwt.serialize();
    }

    static String token(String role) throws Exception {
        return token(cle, role, SITE, "site", 15);
    }

    HttpResponse<String> appeler(String methode, String chemin, String corps, String token) throws Exception {
        var r = HttpRequest.newBuilder(URI.create("http://localhost:" + port + "/api/contenu" + chemin))
                .header("Content-Type", "application/json").header("Origin", SITE);
        if (token != null) r.header("Cookie", "acces=" + token);
        r.method(methode, corps == null ? HttpRequest.BodyPublishers.noBody() : HttpRequest.BodyPublishers.ofString(corps));
        return client.send(r.build(), HttpResponse.BodyHandlers.ofString());
    }

    @Test
    void projetsPublicsModifiesParAdmin() throws Exception {
        assertThat(appeler("GET", "/projets", null, null).body()).contains("Super Morpion", "JavaFX");
        String projet = "{\"titre\":\"Essai\",\"resume\":\"Un projet\",\"technos\":[\"Java\"],\"lien\":\"https://exemple.fr\"}";
        assertThat(appeler("POST", "/projets", projet, null).statusCode()).isEqualTo(401);
        assertThat(appeler("POST", "/projets", projet, token("MEMBRE")).statusCode()).isEqualTo(403);
        assertThat(appeler("POST", "/projets", projet, token("ADMIN")).statusCode()).isEqualTo(201);
        long id = base.sql("SELECT id FROM contenu.projets WHERE titre = 'Essai'").query(Long.class).single();
        assertThat(appeler("PUT", "/projets/" + id, projet.replace("Un projet", "Modifié"), token("ADMIN")).statusCode())
                .isEqualTo(204);
        assertThat(appeler("GET", "/projets", null, null).body()).contains("Modifié");
        assertThat(appeler("DELETE", "/projets/" + id, null, token("MEMBRE")).statusCode()).isEqualTo(403);
        assertThat(appeler("DELETE", "/projets/" + id, null, token("ADMIN")).statusCode()).isEqualTo(204);
        for (String lien : new String[] {"javascript:alert(1)", "//pirate.exemple", "http://exemple.fr"}) {
            assertThat(appeler("POST", "/projets", projet.replace("https://exemple.fr", lien), token("ADMIN")).statusCode())
                    .as(lien).isEqualTo(400);
        }
    }

    @Test
    void tokensRefuses() throws Exception {
        ECKey autre = new ECKeyGenerator(Curve.P_256).keyID("test").generate();
        String[] mauvais = {
                "nimporte.quoi.ici",
                token(autre, "ADMIN", SITE, "site", 15),
                token(cle, "ADMIN", "https://ailleurs.exemple", "site", 15),
                token(cle, "ADMIN", SITE, "autre", 15),
                token(cle, "ADMIN", SITE, "site", -10)};
        for (String t : mauvais) assertThat(appeler("GET", "/messages", null, t).statusCode()).isEqualTo(401);
        assertThat(appeler("GET", "/projets", null, mauvais[4]).statusCode()).as("page publique").isEqualTo(200);
    }

    @Test
    void contact() throws Exception {
        String message = "{\"nom\":\"Ana\",\"email\":\"ana@exemple.fr\",\"message\":\"Bonjour <b>toi</b>\"}";
        assertThat(appeler("POST", "/messages", message, null).statusCode()).isEqualTo(202);
        assertThat(appeler("POST", "/messages", message.replace("}", ",\"site\":\"spam\"}").replace("Ana", "Robot"), null)
                .statusCode()).isEqualTo(202);
        assertThat(appeler("POST", "/messages", "{}", null).statusCode()).isEqualTo(400);
        assertThat(appeler("GET", "/messages", null, token("MEMBRE")).statusCode()).isEqualTo(403);
        assertThat(appeler("GET", "/messages", null, token("ADMIN")).body()).contains("Ana").doesNotContain("Robot");
        for (int i = 0; i < 4; i++) appeler("POST", "/messages", message, null);
        assertThat(appeler("POST", "/messages", message, null).statusCode()).isEqualTo(429);
    }

    @Test
    void mur() throws Exception {
        String trait = "{\"couleur\":11,\"cases\":[[0,0],[47,31],[0,0]]}";
        assertThat(appeler("POST", "/mur", trait, null).statusCode()).isEqualTo(401);
        String moi = token("MEMBRE");
        assertThat(appeler("POST", "/mur", trait, moi).statusCode()).isEqualTo(204);
        String grille = appeler("GET", "/mur", null, null).body();
        assertThat(grille).startsWith("{\"grille\":\"b").endsWith("b\"}").hasSize(48 * 32 + 13);
        for (String mauvais : new String[] {"{\"couleur\":12,\"cases\":[[0,0]]}", "{\"couleur\":1,\"cases\":[[48,0]]}",
                "{\"couleur\":1,\"cases\":[[0]]}", "{\"couleur\":1,\"cases\":[]}", "{\"couleur\":1,\"cases\":[null]}", "{}"}) {
            assertThat(appeler("POST", "/mur", mauvais, moi).statusCode()).as(mauvais).isEqualTo(400);
        }
        assertThat(appeler("DELETE", "/mur", null, moi).statusCode()).isEqualTo(403);
        assertThat(appeler("DELETE", "/mur", null, token("ADMIN")).statusCode()).isEqualTo(204);
    }

    @Test
    void parties() throws Exception {
        String moi = token("MEMBRE");
        String partie = "{\"resultat\":\"gagne\",\"niveau\":\"normal\"}";
        assertThat(appeler("POST", "/parties", partie, moi).statusCode()).isEqualTo(201);
        assertThat(appeler("POST", "/parties", partie.replace("gagne", "triche"), moi).statusCode()).isEqualTo(400);
        assertThat(appeler("GET", "/parties", null, moi).body()).isEqualTo("{\"gagne\":1}");
        assertThat(appeler("GET", "/parties", null, token("MEMBRE")).body()).as("bilan d'un autre").isEqualTo("{}");
        assertThat(appeler("DELETE", "/moi", null, moi).statusCode()).isEqualTo(204);
        assertThat(appeler("GET", "/parties", null, moi).body()).isEqualTo("{}");
    }

    static String joueur(String pseudo) throws Exception {
        SignedJWT modele = SignedJWT.parse(token("MEMBRE"));
        SignedJWT jwt = new SignedJWT(modele.getHeader(),
                new JWTClaimsSet.Builder(modele.getJWTClaimsSet()).claim("pseudo", pseudo).build());
        jwt.sign(new ECDSASigner(cle));
        return jwt.serialize();
    }

    static String champ(HttpResponse<String> r, String nom) {
        var m = java.util.regex.Pattern.compile("\"" + nom + "\":\"?([^\",}]+)").matcher(r.body());
        assertThat(m.find()).as(nom + " dans " + r.body()).isTrue();
        return m.group(1);
    }

    @Test
    void partieADeux() throws Exception {
        String ana = joueur("ana"), bob = joueur("bob"), eve = joueur("eve");
        assertThat(appeler("POST", "/matchs", null, null).statusCode()).isEqualTo(401);
        assertThat(appeler("POST", "/matchs", null, token("MEMBRE")).statusCode()).as("sans pseudo").isEqualTo(409);
        var cree = appeler("POST", "/matchs", null, ana);
        assertThat(cree.statusCode()).isEqualTo(201);
        String m = "/matchs/" + champ(cree, "id");
        assertThat(champ(cree, "etat")).isEqualTo("attente");
        assertThat(appeler("POST", m + "/rejoindre", null, ana).statusCode()).as("contre soi-même").isEqualTo(409);
        assertThat(appeler("POST", m + "/coups", "{\"coup\":0,\"numero\":0}", ana).statusCode()).isEqualTo(403);
        var rejoint = appeler("POST", m + "/rejoindre", null, bob);
        assertThat(rejoint.statusCode()).isEqualTo(200);
        assertThat(appeler("POST", m + "/rejoindre", null, eve).statusCode()).isEqualTo(409);
        boolean bobCommence = champ(rejoint, "moi").equals("X");
        String x = bobCommence ? bob : ana, o = bobCommence ? ana : bob;
        assertThat(appeler("POST", m + "/coups", "{\"coup\":0,\"numero\":0}", o).statusCode()).as("pas son tour").isEqualTo(409);
        assertThat(appeler("POST", m + "/coups", "{\"coup\":0,\"numero\":0}", eve).statusCode()).isEqualTo(403);
        assertThat(appeler("POST", m + "/coups", "{\"coup\":4,\"numero\":0}", x).body()).contains("\"coups\":[4]");
        assertThat(appeler("POST", m + "/coups", "{\"coup\":4,\"numero\":0}", x).body()).as("envoi répété").contains("\"coups\":[4]");
        assertThat(appeler("POST", m + "/coups", "{\"coup\":0,\"numero\":1}", o).statusCode()).as("mauvaise grille").isEqualTo(400);
        assertThat(appeler("POST", m + "/coups", "{\"coup\":40,\"numero\":1}", o).statusCode()).isEqualTo(200);
        assertThat(appeler("GET", m, null, eve).body()).as("spectateur").contains("\"moi\":null", "[4,40]");

        assertThat(appeler("POST", m + "/reclamer", null, o).statusCode()).isEqualTo(409);
        base.sql("UPDATE contenu.matchs SET joue_le = now() - interval '4 days' WHERE id = ?").param(m.substring(8)).update();
        assertThat(appeler("POST", m + "/reclamer", null, x).statusCode()).as("c'est à lui de jouer").isEqualTo(409);
        var fini = appeler("POST", m + "/reclamer", null, o);
        assertThat(champ(fini, "fin")).isEqualTo("temps");
        assertThat(fini.body()).contains("\"resultat\":\"O\"", "\"elo\":1180,\"gain\":-20", "\"elo\":1220,\"gain\":20");
        assertThat(appeler("POST", m + "/abandon", null, x).statusCode()).as("déjà finie").isEqualTo(409);
        assertThat(appeler("GET", "/classement", null, null).body()).contains("ana", "bob").doesNotContain("eve");
        assertThat(appeler("GET", "/matchs", null, ana).body()).contains("finie");

        // Annuler une invitation, puis supprimer un compte en pleine partie.
        String annulee = "/matchs/" + champ(appeler("POST", "/matchs", null, ana), "id");
        assertThat(appeler("POST", annulee + "/abandon", null, bob).statusCode()).isEqualTo(403);
        assertThat(appeler("POST", annulee + "/abandon", null, ana).statusCode()).isEqualTo(204);
        assertThat(appeler("GET", annulee, null, ana).statusCode()).isEqualTo(404);
        String autre = "/matchs/" + champ(appeler("POST", "/matchs", null, ana), "id");
        appeler("POST", autre + "/rejoindre", null, eve);
        assertThat(appeler("DELETE", "/moi", null, ana).statusCode()).isEqualTo(204);
        assertThat(appeler("GET", autre, null, eve).body()).contains("abandon", "compte supprimé").doesNotContain("\"ana\"");
        assertThat(appeler("GET", "/classement", null, null).body()).doesNotContain("ana", "supprimé");
    }

    @Test
    void partieCompleteJusquAuBout() throws Exception {
        String ana = joueur("cleo2"), bob = joueur("bob2");
        var cree = appeler("POST", "/matchs", null, ana);
        String m = "/matchs/" + champ(cree, "id");
        boolean bobCommence = champ(appeler("POST", m + "/rejoindre", null, bob), "moi").equals("X");
        Plateau p = new Plateau();
        int numero = 0;
        while (p.resultat() == null) {
            int coup = 0;
            while (!p.permis(coup)) coup++;
            String qui = (p.joueur() == 1) == bobCommence ? bob : ana;
            p.jouer(coup);
            var r = appeler("POST", m + "/coups", "{\"coup\":" + coup + ",\"numero\":" + numero++ + "}", qui);
            assertThat(r.statusCode()).isEqualTo(200);
            if (p.resultat() != null) assertThat(r.body()).contains("\"resultat\":\"" + p.resultat() + "\"", "\"fin\":\"jeu\"");
        }
    }

    @Test
    void formuleElo() {
        assertThat(Matchs.gain(1200, 1200, 10, 1)).isEqualTo(10);
        assertThat(Matchs.gain(1200, 1600, 10, 1)).as("battre plus fort rapporte plus").isEqualTo(18);
        assertThat(Matchs.gain(1600, 1200, 10, 1)).isEqualTo(2);
        assertThat(Matchs.gain(1200, 1200, 0, 0.5)).isZero();
    }
}
