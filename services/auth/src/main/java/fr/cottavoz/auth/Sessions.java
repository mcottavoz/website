package fr.cottavoz.auth;

import java.time.Duration;
import java.time.OffsetDateTime;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * Sessions longues. Le jeton change à chaque renouvellement : si un ancien jeton revient,
 * c'est qu'il a été copié, et toute la connexion est coupée.
 */
@Component
class Sessions {
    static final Duration DUREE = Duration.ofDays(30);
    private static final Duration TOLERANCE = Duration.ofSeconds(10);
    private final JdbcClient base;

    Sessions(JdbcClient base) {
        this.base = base;
    }

    record Renouvellement(UUID compte, String jeton) {}

    private record Ligne(UUID famille, UUID compte, OffsetDateTime expireLe, OffsetDateTime remplaceeLe) {}

    String ouvrir(UUID compte) {
        return ajouter(UUID.randomUUID(), compte);
    }

    private String ajouter(UUID famille, UUID compte) {
        String jeton = Alea.jeton();
        base.sql("INSERT INTO auth.sessions (empreinte, famille, compte, expire_le) VALUES (?, ?, ?, ?)")
                .param(Alea.empreinte(jeton)).param(famille).param(compte).param(OffsetDateTime.now().plus(DUREE))
                .update();
        return jeton;
    }

    /**
     * Vide si la session n'est plus valable. Le jeton est null quand un autre onglet vient de
     * renouveler la session : le navigateur a déjà reçu les nouveaux cookies.
     */
    @Transactional
    public Optional<Renouvellement> renouveler(String jeton) {
        String empreinte = Alea.empreinte(jeton);
        Ligne ligne = base.sql("""
                        SELECT famille, compte, expire_le, remplacee_le FROM auth.sessions
                        WHERE empreinte = ? FOR UPDATE""")
                .param(empreinte)
                .query((r, n) -> new Ligne(r.getObject(1, UUID.class), r.getObject(2, UUID.class),
                        r.getObject(3, OffsetDateTime.class), r.getObject(4, OffsetDateTime.class)))
                .optional().orElse(null);
        OffsetDateTime maintenant = OffsetDateTime.now();
        if (ligne == null || ligne.expireLe().isBefore(maintenant)) return Optional.empty();
        if (ligne.remplaceeLe() != null) {
            if (ligne.remplaceeLe().plus(TOLERANCE).isAfter(maintenant)) {
                return Optional.of(new Renouvellement(ligne.compte(), null));
            }
            base.sql("DELETE FROM auth.sessions WHERE famille = ?").param(ligne.famille()).update();
            return Optional.empty();
        }
        base.sql("UPDATE auth.sessions SET remplacee_le = ? WHERE empreinte = ?")
                .param(maintenant).param(empreinte).update();
        return Optional.of(new Renouvellement(ligne.compte(), ajouter(ligne.famille(), ligne.compte())));
    }

    void fermer(String jeton) {
        base.sql("""
                DELETE FROM auth.sessions WHERE famille IN
                (SELECT famille FROM auth.sessions WHERE empreinte = ?)""")
                .param(Alea.empreinte(jeton)).update();
    }

    void toutFermer(UUID compte) {
        base.sql("DELETE FROM auth.sessions WHERE compte = ?").param(compte).update();
    }
}
