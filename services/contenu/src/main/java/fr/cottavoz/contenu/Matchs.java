package fr.cottavoz.contenu;

import java.security.SecureRandom;
import java.time.Duration;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

/**
 * Super Morpion à deux. Le serveur rejoue la partie et vérifie chaque coup, puis met à jour le
 * classement Elo dans la même transaction.
 */
@RestController
class Matchs {
    private static final Duration PATIENCE = Duration.ofDays(3);
    private static final String LETTRES = "abcdefghjkmnpqrstuvwxyz23456789";
    private static final SecureRandom HASARD = new SecureRandom();
    private static final String LECTURE = """
            SELECT m.id, m.createur, m.x, m.o, m.coups, m.resultat, m.fin, m.gain_x, m.gain_o, m.joue_le,
                   c.pseudo, jx.pseudo, jx.elo, jo.pseudo, jo.elo
            FROM contenu.matchs m JOIN contenu.joueurs c ON c.compte = m.createur
            LEFT JOIN contenu.joueurs jx ON jx.compte = m.x LEFT JOIN contenu.joueurs jo ON jo.compte = m.o
            """;
    private final JdbcClient base;
    private final Limiteur limiteur;

    Matchs(JdbcClient base, Limiteur limiteur) {
        this.base = base;
        this.limiteur = limiteur;
    }

    record Joueur(String pseudo, Integer elo, Integer gain) {}

    /** {@code moi} vaut X, O, ou null pour un spectateur. */
    record Vue(String id, String etat, String createur, boolean aMoi, Joueur x, Joueur o, String moi,
               List<Integer> coups, String resultat, String fin, boolean reclamable, OffsetDateTime joueLe) {}

    record Rang(String pseudo, int elo, int parties) {}
    record Coup(int coup, int numero) {}

    private record Ligne(String id, UUID createur, UUID x, UUID o, String coups, String resultat, String fin,
                         Integer gainX, Integer gainO, OffsetDateTime joueLe, String pseudoCreateur,
                         String pseudoX, Integer eloX, String pseudoO, Integer eloO) {

        /** 1 pour X, 2 pour O, 0 pour les autres. */
        int place(UUID compte) {
            return compte.equals(x) ? 1 : compte.equals(o) ? 2 : 0;
        }

        Vue vue(UUID compte) {
            int place = place(compte);
            boolean commencee = x != null;
            boolean reclamable = resultat == null && commencee && place != 0
                    && Plateau.rejouer(coups).joueur() != place
                    && joueLe.plus(PATIENCE).isBefore(OffsetDateTime.now());
            return new Vue(id, resultat != null ? "finie" : commencee ? "encours" : "attente", pseudoCreateur,
                    compte.equals(createur),
                    commencee ? new Joueur(pseudoX, eloX, gainX) : null,
                    commencee ? new Joueur(pseudoO, eloO, gainO) : null,
                    place == 1 ? "X" : place == 2 ? "O" : null,
                    coups.isEmpty() ? List.of() : List.of(coups.split(",")).stream().map(Integer::valueOf).toList(),
                    resultat, fin, reclamable, joueLe);
        }
    }

    @GetMapping("/api/contenu/classement")
    List<Rang> classement() {
        return base.sql("""
                        SELECT pseudo, elo, parties FROM contenu.joueurs WHERE parties > 0 AND NOT parti
                        ORDER BY elo DESC, parties DESC, pseudo LIMIT 50""")
                .query((r, n) -> new Rang(r.getString(1), r.getInt(2), r.getInt(3))).list();
    }

    /** Mes parties en cours, puis les dernières terminées. */
    @GetMapping("/api/contenu/matchs")
    List<Vue> lister(@AuthenticationPrincipal Jwt token) {
        UUID moi = UUID.fromString(token.getSubject());
        return base.sql(LECTURE + """
                        WHERE m.createur = ? OR m.x = ? OR m.o = ?
                        ORDER BY m.resultat IS NOT NULL, m.joue_le DESC LIMIT 30""")
                .param(moi).param(moi).param(moi).query(Matchs::ligne).list().stream().map(l -> l.vue(moi)).toList();
    }

    @GetMapping("/api/contenu/matchs/{id}")
    Vue voir(@PathVariable String id, @AuthenticationPrincipal Jwt token) {
        return lire(id, false).vue(UUID.fromString(token.getSubject()));
    }

    @PostMapping("/api/contenu/matchs")
    @Transactional
    public ResponseEntity<Vue> creer(@AuthenticationPrincipal Jwt token) {
        UUID moi = joueur(token);
        limiteur.compter("match:" + moi, 20, Duration.ofHours(1));
        long enAttente = base.sql("SELECT count(*) FROM contenu.matchs WHERE createur = ? AND x IS NULL")
                .param(moi).query(Long.class).single();
        if (enAttente >= 5) {
            throw new Erreur(HttpStatus.CONFLICT, "Tu as déjà 5 invitations en attente. Annules-en une d'abord.");
        }
        StringBuilder id = new StringBuilder();
        for (int i = 0; i < 10; i++) id.append(LETTRES.charAt(HASARD.nextInt(LETTRES.length())));
        base.sql("INSERT INTO contenu.matchs (id, createur) VALUES (?, ?)").param(id.toString()).param(moi).update();
        return ResponseEntity.status(HttpStatus.CREATED).body(lire(id.toString(), false).vue(moi));
    }

    @PostMapping("/api/contenu/matchs/{id}/rejoindre")
    @Transactional
    public Vue rejoindre(@PathVariable String id, @AuthenticationPrincipal Jwt token) {
        UUID moi = joueur(token);
        Ligne m = lire(id, true);
        if (m.place(moi) != 0) return m.vue(moi);
        if (m.createur().equals(moi)) {
            throw new Erreur(HttpStatus.CONFLICT, "C'est ta partie : envoie le lien à quelqu'un d'autre.");
        }
        if (m.x() != null) throw new Erreur(HttpStatus.CONFLICT, "Quelqu'un a déjà rejoint cette partie.");
        boolean createurCommence = HASARD.nextBoolean();
        base.sql("UPDATE contenu.matchs SET x = ?, o = ?, joue_le = now() WHERE id = ?")
                .param(createurCommence ? m.createur() : moi).param(createurCommence ? moi : m.createur()).param(id)
                .update();
        return lire(id, false).vue(moi);
    }

    @PostMapping("/api/contenu/matchs/{id}/coups")
    @Transactional
    public Vue jouer(@PathVariable String id, @RequestBody Coup coup, @AuthenticationPrincipal Jwt token) {
        UUID moi = joueur(token);
        Ligne m = enCours(id, moi);
        Plateau plateau = Plateau.rejouer(m.coups());
        int numero = m.coups().isEmpty() ? 0 : m.coups().split(",").length;
        // Un envoi répété après une coupure réseau ne joue pas deux fois.
        if (coup.numero() != numero) return m.vue(moi);
        if (plateau.joueur() != m.place(moi)) throw new Erreur(HttpStatus.CONFLICT, "Ce n'est pas ton tour.");
        if (!plateau.permis(coup.coup())) throw new Erreur(HttpStatus.BAD_REQUEST, "Ce coup n'est pas permis.");
        plateau.jouer(coup.coup());
        base.sql("UPDATE contenu.matchs SET coups = ?, joue_le = now() WHERE id = ?")
                .param(numero == 0 ? "" + coup.coup() : m.coups() + "," + coup.coup()).param(id).update();
        if (plateau.resultat() != null) terminer(m, plateau.resultat(), "jeu");
        return lire(id, false).vue(moi);
    }

    /** Abandonne une partie commencée, ou annule une invitation que personne n'a prise. */
    @PostMapping("/api/contenu/matchs/{id}/abandon")
    @Transactional
    public ResponseEntity<Vue> abandonner(@PathVariable String id, @AuthenticationPrincipal Jwt token) {
        UUID moi = joueur(token);
        Ligne m = lire(id, true);
        if (m.x() == null && m.createur().equals(moi)) {
            base.sql("DELETE FROM contenu.matchs WHERE id = ?").param(id).update();
            return ResponseEntity.noContent().build();
        }
        controler(m, moi);
        terminer(m, m.place(moi) == 1 ? "O" : "X", "abandon");
        return ResponseEntity.ok(lire(id, false).vue(moi));
    }

    /** L'adversaire n'a pas joué depuis trois jours : la partie est gagnée. */
    @PostMapping("/api/contenu/matchs/{id}/reclamer")
    @Transactional
    public Vue reclamer(@PathVariable String id, @AuthenticationPrincipal Jwt token) {
        UUID moi = joueur(token);
        Ligne m = enCours(id, moi);
        if (!m.vue(moi).reclamable()) {
            throw new Erreur(HttpStatus.CONFLICT, "Ton adversaire a encore le temps de jouer.");
        }
        terminer(m, m.place(moi) == 1 ? "X" : "O", "temps");
        return lire(id, false).vue(moi);
    }

    /** Un compte est supprimé : ses parties en cours sont perdues et son pseudo est effacé. */
    void quitter(UUID compte) {
        base.sql("DELETE FROM contenu.matchs WHERE createur = ? AND x IS NULL").param(compte).update();
        List<String> enCours = base.sql("SELECT id FROM contenu.matchs WHERE (x = ? OR o = ?) AND resultat IS NULL ORDER BY id")
                .param(compte).param(compte).query(String.class).list();
        for (String id : enCours) {
            Ligne m = lire(id, true);
            if (m.resultat() == null) terminer(m, m.place(compte) == 1 ? "O" : "X", "abandon");
        }
        base.sql("UPDATE contenu.joueurs SET pseudo = 'compte supprimé', parti = true WHERE compte = ?")
                .param(compte).update();
    }

    private Ligne enCours(String id, UUID moi) {
        Ligne m = lire(id, true);
        controler(m, moi);
        return m;
    }

    private static void controler(Ligne m, UUID moi) {
        if (m.place(moi) == 0) throw new Erreur(HttpStatus.FORBIDDEN, "Tu ne joues pas dans cette partie.");
        if (m.resultat() != null) throw new Erreur(HttpStatus.CONFLICT, "Cette partie est terminée.");
    }

    private void terminer(Ligne m, String resultat, String fin) {
        record Niveau(UUID compte, int elo, int parties) {}
        // Toujours dans le même ordre : deux parties qui finissent ensemble ne se bloquent pas.
        List<Niveau> deux = base.sql("""
                        SELECT compte, elo, parties FROM contenu.joueurs WHERE compte IN (?, ?)
                        ORDER BY compte FOR UPDATE""")
                .param(m.x()).param(m.o())
                .query((r, n) -> new Niveau(r.getObject(1, UUID.class), r.getInt(2), r.getInt(3))).list();
        Niveau x = deux.get(deux.get(0).compte().equals(m.x()) ? 0 : 1);
        Niveau o = deux.get(deux.get(0).compte().equals(m.x()) ? 1 : 0);
        double score = resultat.equals("X") ? 1 : resultat.equals("O") ? 0 : 0.5;
        int gainX = gain(x.elo(), o.elo(), x.parties(), score);
        int gainO = gain(o.elo(), x.elo(), o.parties(), 1 - score);
        base.sql("UPDATE contenu.matchs SET resultat = ?, fin = ?, gain_x = ?, gain_o = ?, joue_le = now() WHERE id = ?")
                .param(resultat).param(fin).param(gainX).param(gainO).param(m.id()).update();
        for (var j : List.of(new Niveau(m.x(), gainX, 0), new Niveau(m.o(), gainO, 0))) {
            base.sql("UPDATE contenu.joueurs SET elo = elo + ?, parties = parties + 1 WHERE compte = ?")
                    .param(j.elo()).param(j.compte()).update();
        }
    }

    /** Formule Elo des échecs. Les dix premières parties comptent double, pour vite trouver son niveau. */
    static int gain(int elo, int adverse, int parties, double score) {
        double attendu = 1 / (1 + Math.pow(10, (adverse - elo) / 400.0));
        return (int) Math.round((parties < 10 ? 40 : 20) * (score - attendu));
    }

    /** Enregistre le joueur à sa première partie, et suit ses changements de pseudo. */
    private UUID joueur(Jwt token) {
        String pseudo = token.getClaimAsString("pseudo");
        if (pseudo == null) throw new Erreur(HttpStatus.CONFLICT, "Choisis d'abord un pseudo, dans ton compte.");
        UUID compte = UUID.fromString(token.getSubject());
        base.sql("""
                        INSERT INTO contenu.joueurs (compte, pseudo) VALUES (?, ?)
                        ON CONFLICT (compte) DO UPDATE SET pseudo = EXCLUDED.pseudo
                        WHERE contenu.joueurs.pseudo <> EXCLUDED.pseudo""")
                .param(compte).param(pseudo).update();
        return compte;
    }

    private Ligne lire(String id, boolean verrou) {
        return base.sql(LECTURE + "WHERE m.id = ?" + (verrou ? " FOR UPDATE OF m" : "")).param(id)
                .query(Matchs::ligne).optional()
                .orElseThrow(() -> new Erreur(HttpStatus.NOT_FOUND, "Cette partie n'existe pas ou a été annulée."));
    }

    private static Ligne ligne(java.sql.ResultSet r, int n) throws java.sql.SQLException {
        return new Ligne(r.getString(1), r.getObject(2, UUID.class), r.getObject(3, UUID.class),
                r.getObject(4, UUID.class), r.getString(5), r.getString(6), r.getString(7),
                r.getObject(8, Integer.class), r.getObject(9, Integer.class), r.getObject(10, OffsetDateTime.class),
                r.getString(11), r.getString(12), r.getObject(13, Integer.class), r.getString(14),
                r.getObject(15, Integer.class));
    }
}
