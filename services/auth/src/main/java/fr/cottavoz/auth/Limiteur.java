package fr.cottavoz.auth;

import java.time.Duration;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/** Limite de tentatives, gardée en base pour survivre aux redémarrages. */
@Component
class Limiteur {
    private final JdbcClient base;

    Limiteur(JdbcClient base) {
        this.base = base;
    }

    /** Compte une tentative, puis refuse si la clé en a fait plus de {@code max} sur la période. */
    void compter(String cle, int max, Duration periode) {
        base.sql("INSERT INTO auth.tentatives (cle) VALUES (?)").param(cle).update();
        long total = base.sql("""
                        SELECT count(*) FROM auth.tentatives
                        WHERE cle = ? AND faite_le > now() - make_interval(secs => ?)""")
                .param(cle).param((double) periode.toSeconds()).query(Long.class).single();
        if (total > max) {
            throw new Erreur(HttpStatus.TOO_MANY_REQUESTS, "Trop de tentatives. Réessaie dans "
                    + (periode.toMinutes() > 60 ? "quelques heures." : periode.toMinutes() + " minutes."));
        }
    }

    void oublier(String cle) {
        base.sql("DELETE FROM auth.tentatives WHERE cle = ?").param(cle).update();
    }

    void nettoyer() {
        base.sql("DELETE FROM auth.tentatives WHERE faite_le < now() - interval '1 day'").update();
        base.sql("DELETE FROM auth.jetons WHERE expire_le < now()").update();
        base.sql("DELETE FROM auth.sessions WHERE expire_le < now()").update();
    }
}
