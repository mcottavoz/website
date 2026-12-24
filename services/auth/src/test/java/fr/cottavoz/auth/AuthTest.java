package fr.cottavoz.auth;

import static org.assertj.core.api.Assertions.assertThat;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;
import org.springframework.jdbc.core.simple.JdbcClient;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, properties = {
        "site.cle-maitre=une-cle-de-test-assez-longue-0123456789", "site.bcrypt-cout=10",
        "site.mail-mode=journal", "site.admin-email=patron@exemple.fr"})
class AuthTest {
    static final String SITE = "http://localhost:8080";
    static final String SECRET = "correct cheval pile";
    static final BlockingQueue<String> BOITE = new LinkedBlockingQueue<>();

    @TestConfiguration
    static class FauxCourrier {
        @Bean
        @Primary
        Courrier courrierDeTest(Reglages reglages) {
            return new Courrier(reglages) {
                @Override
                protected void expedier(String adresse, String sujet, String texte) {
                    BOITE.add(texte);
                }
            };
        }
    }

    @Value("${local.server.port}") int port;
    @Autowired JdbcClient base;
    final HttpClient client = HttpClient.newHttpClient();
    String email;
    String pseudo;

    @BeforeEach
    void preparer() {
        BOITE.clear();
        base.sql("DELETE FROM auth.tentatives").update();
        email = UUID.randomUUID() + "@exemple.fr";
        pseudo = "É" + UUID.randomUUID().toString().substring(0, 8);
    }

    HttpResponse<String> appeler(String methode, String chemin, String corps, String cookies, String origine)
            throws Exception {
        var r = HttpRequest.newBuilder(URI.create("http://localhost:" + port + "/api/auth" + chemin))
                .header("Content-Type", "application/json");
        if (origine != null) r.header("Origin", origine);
        if (cookies != null) r.header("Cookie", cookies);
        r.method(methode, corps == null ? HttpRequest.BodyPublishers.noBody() : HttpRequest.BodyPublishers.ofString(corps));
        return client.send(r.build(), HttpResponse.BodyHandlers.ofString());
    }

    HttpResponse<String> post(String chemin, String corps, String cookies) throws Exception {
        return appeler("POST", chemin, corps, cookies, SITE);
    }

    String corps(String motDePasse) {
        return "{\"nom\":\"" + pseudo + "\",\"email\":\"" + email + "\",\"motDePasse\":\"" + motDePasse + "\"}";
    }

    String jetonRecu() throws Exception {
        String texte = BOITE.poll(5, TimeUnit.SECONDS);
        assertThat(texte).isNotNull();
        Matcher m = Pattern.compile("#\\w+=(\\S+)").matcher(texte);
        assertThat(m.find()).isTrue();
        return "{\"jeton\":\"" + m.group(1) + "\",\"motDePasse\":\"un autre secret long\"}";
    }

    static String cookies(HttpResponse<?> reponse) {
        List<String> poses = reponse.headers().allValues("Set-Cookie");
        assertThat(poses).hasSize(2).allMatch(c -> c.contains("HttpOnly") && c.contains("SameSite=Strict"));
        return poses.get(0).split(";")[0] + "; " + poses.get(1).split(";")[0];
    }

    String compteConnecte() throws Exception {
        assertThat(post("/inscription", corps(SECRET), null).statusCode()).isEqualTo(202);
        assertThat(post("/inscription/confirmer", jetonRecu(), null).statusCode()).isEqualTo(204);
        var r = post("/connexion", corps(SECRET), null);
        assertThat(r.statusCode()).isEqualTo(200);
        return cookies(r);
    }

    @Test
    void parcoursComplet() throws Exception {
        assertThat(post("/inscription", corps(SECRET), null).statusCode()).isEqualTo(202);
        String jeton = jetonRecu();
        assertThat(post("/connexion", corps(SECRET), null).statusCode()).as("avant confirmation").isEqualTo(401);
        assertThat(post("/inscription/confirmer", jeton, null).statusCode()).isEqualTo(204);
        assertThat(post("/inscription/confirmer", jeton, null).statusCode()).as("lien à usage unique").isEqualTo(400);
        String cookies = cookies(post("/connexion", corps(SECRET), null));
        var moi = appeler("GET", "/moi", null, cookies, null);
        assertThat(moi.statusCode()).isEqualTo(200);
        assertThat(moi.body()).contains(email, "MEMBRE", pseudo, "\"pseudoAChoisir\":false").doesNotContain("$2a$");
        assertThat(appeler("GET", "/moi", null, null, null).statusCode()).isEqualTo(401);
    }

    @Test
    void motDePasseHacheEtJetonsJamaisEnClair() throws Exception {
        post("/inscription", corps(SECRET), null);
        String jeton = jetonRecu();
        assertThat(base.sql("SELECT mot_de_passe FROM auth.jetons WHERE email = ?").param(email)
                .query(String.class).single()).startsWith("$2a$10$");
        assertThat(jeton).doesNotContain(base.sql("SELECT empreinte FROM auth.jetons WHERE email = ?").param(email)
                .query(String.class).single());
        assertThat(base.sql("SELECT contenu FROM auth.cle_signature").query(String.class).optional().orElse(""))
                .doesNotContain("P-256");
    }

    @Test
    void adresseDejaPriseNonRevelee() throws Exception {
        compteConnecte();
        pseudo = "autre-" + email.substring(0, 5);
        var r = post("/inscription", corps(SECRET), null);
        assertThat(r.statusCode()).isEqualTo(202);
        assertThat(r.body()).isEmpty();
        assertThat(BOITE.poll(5, TimeUnit.SECONDS)).contains("déjà");
        assertThat(post("/mot-de-passe/oubli", "{\"email\":\"inconnu@exemple.fr\"}", null).statusCode()).isEqualTo(202);
    }

    @Test
    void sessionRenouveleePuisVolDetecte() throws Exception {
        String anciens = compteConnecte();
        String nouveaux = cookies(post("/rafraichir", null, anciens));
        assertThat(nouveaux).isNotEqualTo(anciens);
        // Deux onglets en même temps : toléré, mais aucun nouveau jeton n'est donné.
        var memeInstant = post("/rafraichir", null, anciens);
        assertThat(memeInstant.statusCode()).isEqualTo(204);
        assertThat(memeInstant.headers().allValues("Set-Cookie")).isEmpty();
        // Plus tard, un ancien jeton coupe toute la connexion.
        base.sql("UPDATE auth.sessions SET remplacee_le = remplacee_le - interval '1 minute'").update();
        assertThat(post("/rafraichir", null, anciens).statusCode()).isEqualTo(401);
        assertThat(post("/rafraichir", null, nouveaux).statusCode()).isEqualTo(401);
    }

    @Test
    void deconnexion() throws Exception {
        String cookies = compteConnecte();
        assertThat(post("/deconnexion", null, cookies).statusCode()).isEqualTo(204);
        assertThat(post("/rafraichir", null, cookies).statusCode()).isEqualTo(401);
    }

    @Test
    void motDePasseOublie() throws Exception {
        String cookies = compteConnecte();
        assertThat(post("/mot-de-passe/oubli", corps(""), null).statusCode()).isEqualTo(202);
        String jeton = jetonRecu();
        assertThat(post("/inscription/confirmer", jeton, null).statusCode()).as("mauvais usage").isEqualTo(400);
        assertThat(post("/mot-de-passe/reinitialiser", jeton, null).statusCode()).isEqualTo(204);
        assertThat(post("/mot-de-passe/reinitialiser", jeton, null).statusCode()).isEqualTo(400);
        assertThat(post("/rafraichir", null, cookies).statusCode()).as("sessions coupées").isEqualTo(401);
        assertThat(post("/connexion", corps(SECRET), null).statusCode()).isEqualTo(401);
        assertThat(post("/connexion", corps("un autre secret long"), null).statusCode()).isEqualTo(200);
    }

    @Test
    void changementEtSuppression() throws Exception {
        String cookies = compteConnecte();
        assertThat(post("/mot-de-passe", "{\"ancien\":\"faux\",\"nouveau\":\"encore un secret\"}", cookies).statusCode())
                .isEqualTo(403);
        assertThat(post("/mot-de-passe", "{\"ancien\":\"" + SECRET + "\",\"nouveau\":\"encore un secret\"}", cookies)
                .statusCode()).isEqualTo(204);
        cookies = cookies(post("/connexion", corps("encore un secret"), null));
        assertThat(post("/compte/supprimer", corps("faux"), cookies).statusCode()).isEqualTo(403);
        assertThat(post("/compte/supprimer", corps("encore un secret"), cookies).statusCode()).isEqualTo(204);
        assertThat(appeler("GET", "/moi", null, cookies, null).statusCode()).isEqualTo(401);
    }

    @Test
    void tentativesLimitees() throws Exception {
        for (int i = 0; i < 5; i++) {
            assertThat(post("/connexion", corps("mauvais mot de passe"), null).statusCode()).isEqualTo(401);
        }
        assertThat(post("/connexion", corps("mauvais mot de passe"), null).statusCode()).isEqualTo(429);
    }

    @Test
    void autreOrigineRefusee() throws Exception {
        for (String origine : new String[] {null, "https://pirate.exemple", "null"}) {
            assertThat(appeler("POST", "/connexion", corps(SECRET), null, origine).statusCode()).isEqualTo(403);
        }
    }

    @Test
    void saisiesRefusees() throws Exception {
        for (String mauvais : List.of("court", "aaaaaaaaaaaaaaaa", "é".repeat(40), email.split("@")[0])) {
            assertThat(post("/inscription", corps(mauvais), null).statusCode()).as(mauvais).isEqualTo(400);
        }
        assertThat(post("/inscription", "{\"nom\":\"<b>\",\"email\":\"a@b.fr\",\"motDePasse\":\"" + SECRET + "\"}", null)
                .statusCode()).isEqualTo(400);
        assertThat(post("/inscription", "pas du json", null).statusCode()).isEqualTo(400);
        assertThat(post("/inscription", "{}", null).statusCode()).isEqualTo(400);
    }

    @Test
    void tokenFalsifieRefuse() throws Exception {
        String acces = compteConnecte().split(";")[0];
        String[] parties = acces.substring("acces=".length()).split("\\.");
        String admin = new String(java.util.Base64.getUrlDecoder().decode(parties[1])).replace("MEMBRE", "ADMIN");
        String faux = parties[0] + "." + java.util.Base64.getUrlEncoder().withoutPadding()
                .encodeToString(admin.getBytes()) + "." + parties[2];
        assertThat(appeler("GET", "/moi", null, "acces=" + faux, null).statusCode()).isEqualTo(401);
    }

    @Test
    void adminEtClesPubliques() throws Exception {
        base.sql("DELETE FROM auth.comptes WHERE email = 'patron@exemple.fr'").update();
        email = "patron@exemple.fr";
        assertThat(appeler("GET", "/moi", null, compteConnecte(), null).body()).contains("ADMIN");
        var jwks = appeler("GET", "/jwks.json", null, null, null);
        assertThat(jwks.body()).contains("P-256").doesNotContain("\"d\"");
    }

    @Test
    void pseudosUniques() throws Exception {
        String cookies = compteConnecte();
        String pris = pseudo;
        email = "autre-" + email;
        pseudo = pris.replace("É", "e").toUpperCase();
        assertThat(post("/inscription", corps(SECRET), null).statusCode()).as("même pseudo sans accent").isEqualTo(409);
        for (String mauvais : List.of("ab", "treizelettres", "a b c", "<b>x", "日本語")) {
            assertThat(post("/pseudo", "{\"pseudo\":\"" + mauvais + "\"}", cookies).statusCode()).as(mauvais).isEqualTo(400);
        }
        assertThat(post("/pseudo", "{\"pseudo\":\"libre\"}", null).statusCode()).isEqualTo(401);
        String neuf = "n-" + pris.substring(1);
        var r = post("/pseudo", "{\"pseudo\":\"" + neuf + "\"}", cookies);
        assertThat(r.statusCode()).isEqualTo(200);
        String token = r.headers().firstValue("Set-Cookie").orElseThrow().split("[=;]")[1];
        assertThat(new String(java.util.Base64.getUrlDecoder().decode(token.split("\\.")[1]))).contains(neuf);
        pseudo = neuf;
        assertThat(post("/inscription", corps(SECRET), null).statusCode()).isEqualTo(409);
    }

    @Test
    void ancienCompteSansPseudo() throws Exception {
        String cookies = compteConnecte();
        base.sql("UPDATE auth.comptes SET nom = 'Un nom beaucoup trop long', pseudo_cle = NULL WHERE email = ?")
                .param(email).update();
        assertThat(appeler("GET", "/moi", null, cookies, null).body()).contains("\"pseudoAChoisir\":true");
        assertThat(post("/pseudo", "{\"pseudo\":\"" + pseudo + "\"}", cookies).body()).contains("\"pseudoAChoisir\":false");
    }
}
