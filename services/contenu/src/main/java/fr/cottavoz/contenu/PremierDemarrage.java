package fr.cottavoz.contenu;

import java.io.InputStream;
import java.util.List;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.json.JsonMapper;

/** Remplit une base neuve : les projets de départ, et le mur de la première version du site. */
@Component
class PremierDemarrage implements ApplicationRunner {
    private final JdbcClient base;
    private final JsonMapper json;
    private final Projets projets;

    PremierDemarrage(JdbcClient base, JsonMapper json, Projets projets) {
        this.base = base;
        this.json = json;
        this.projets = projets;
    }

    @Override
    @Transactional
    public void run(ApplicationArguments args) throws Exception {
        if (premiereFois("projets")) {
            try (InputStream flux = new ClassPathResource("projets.json").getInputStream()) {
                int ordre = 0;
                for (Projets.Projet p : List.of(json.readValue(flux, Projets.Projet[].class))) {
                    projets.ajouter(new Projets.Projet(null, p.titre(), p.resume(), p.technos(), p.lien(), p.demo(), ordre++));
                }
            }
        }
        if (premiereFois("mur")) {
            String ancien = base.sql("SELECT to_regclass('public.pixels')::text").query(String.class).optional().orElse(null);
            if (ancien != null) {
                base.sql("""
                        INSERT INTO contenu.pixels (x, y, couleur) SELECT x, y, couleur FROM public.pixels
                        WHERE x BETWEEN 0 AND 47 AND y BETWEEN 0 AND 31 AND couleur BETWEEN 0 AND 11
                        ON CONFLICT DO NOTHING""").update();
            }
        }
    }

    private boolean premiereFois(String etape) {
        return base.sql("INSERT INTO contenu.etapes VALUES (?) ON CONFLICT DO NOTHING").param(etape).update() == 1;
    }
}
