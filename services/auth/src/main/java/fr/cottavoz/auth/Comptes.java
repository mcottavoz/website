package fr.cottavoz.auth;

import java.nio.charset.StandardCharsets;
import java.text.Normalizer;
import java.time.Duration;
import java.time.OffsetDateTime;
import java.util.Locale;
import java.util.Optional;
import java.util.UUID;
import java.util.regex.Pattern;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Inscription, connexion et mots de passe. */
@Service
class Comptes {
    private static final Pattern EMAIL = Pattern.compile("[^\\s@<>\",;:]{1,64}@[^\\s@<>\",;:]+\\.[^\\s@<>\",;:.]{2,}");
    private static final Pattern PSEUDO = Pattern.compile("[a-z0-9-]{3,12}");
    private static final Pattern ACCENTS = Pattern.compile("[\\u0300-\\u036f]");

    private final JdbcClient base;
    private final PasswordEncoder encodeur;
    private final Limiteur limiteur;
    private final Sessions sessions;
    private final Courrier courrier;
    private final Reglages reglages;
    private final String empreinteFactice;

    Comptes(JdbcClient base, PasswordEncoder encodeur, Limiteur limiteur, Sessions sessions,
            Courrier courrier, Reglages reglages) {
        this.base = base;
        this.encodeur = encodeur;
        this.limiteur = limiteur;
        this.sessions = sessions;
        this.courrier = courrier;
        this.reglages = reglages;
        this.empreinteFactice = encodeur.encode(Alea.jeton());
    }

    void inscrire(String nom, String email, String motDePasse, String ip) {
        exigerCourrier();
        String adresse = adresse(email);
        String pseudo = pseudo(nom);
        controlerMotDePasse(motDePasse, adresse);
        if (pseudoPris(pseudo)) throw pseudoDejaPris();
        compterCourrier(adresse, ip);
        // Haché dans tous les cas : la réponse prend le même temps, que le compte existe ou non.
        String hache = encodeur.encode(motDePasse);
        if (parEmail(adresse).isPresent()) {
            courrier.envoyer(adresse, "Tu as déjà un compte", """
                    Bonjour,

                    Quelqu'un, sans doute toi, a voulu créer un compte avec cette adresse, mais elle en a déjà un.
                    Pour te connecter ou changer de mot de passe : %s/compte

                    Si ce n'était pas toi, tu peux ignorer ce message.
                    """.formatted(reglages.url()));
            return;
        }
        String jeton = ajouterJeton("inscription", adresse, pseudo, hache, Duration.ofHours(24));
        courrier.envoyer(adresse, "Confirme ton adresse e-mail", """
                Bonjour,

                Pour créer ton compte, confirme ton adresse avec ce lien, valable 24 heures :
                %s/compte#confirmer=%s

                Si tu n'as rien demandé, ignore ce message : aucun compte ne sera créé.
                """.formatted(reglages.url(), jeton));
    }

    @Transactional
    public void confirmer(String jeton) {
        record Demande(String email, String nom, String motDePasse) {}
        Demande d = base.sql("""
                        DELETE FROM auth.jetons WHERE empreinte = ? AND usage = 'inscription' AND expire_le > now()
                        RETURNING email, nom, mot_de_passe""")
                .param(Alea.empreinte(present(jeton)))
                .query((r, n) -> new Demande(r.getString(1), r.getString(2), r.getString(3)))
                .optional().orElseThrow(Comptes::lienPerime);
        int crees = base.sql("""
                        INSERT INTO auth.comptes (id, email, nom, pseudo_cle, mot_de_passe) VALUES (?, ?, ?, ?, ?)
                        ON CONFLICT (email) DO NOTHING""")
                .param(UUID.randomUUID()).param(d.email()).param(d.nom())
                // Pseudo pris entre-temps : le compte est créé quand même, et en choisira un autre.
                .param(4, pseudoPris(d.nom()) ? null : cle(d.nom()), java.sql.Types.VARCHAR)
                .param(5, d.motDePasse()).update();
        base.sql("DELETE FROM auth.jetons WHERE email = ? AND usage = 'inscription'").param(d.email()).update();
        if (crees == 0) throw lienPerime();
    }

    Compte connecter(String email, String motDePasse, String ip) {
        String adresse = adresse(email);
        String cle = "connexion:" + adresse + "|" + ip;
        limiteur.compter("connexion-ip:" + ip, 50, Duration.ofMinutes(15));
        limiteur.compter("connexion-compte:" + adresse, 30, Duration.ofMinutes(15));
        limiteur.compter(cle, 5, Duration.ofMinutes(15));
        Optional<Compte> compte = parEmail(adresse);
        boolean valide = correspond(motDePasse, compte.map(Compte::motDePasse).orElse(empreinteFactice));
        if (compte.isEmpty() || !valide) {
            throw new Erreur(HttpStatus.UNAUTHORIZED,
                    "E-mail ou mot de passe incorrect. Si tu viens de t'inscrire, confirme d'abord ton adresse.");
        }
        limiteur.oublier(cle);
        limiteur.nettoyer();
        return compte.get();
    }

    void oublier(String email, String ip) {
        exigerCourrier();
        String adresse = adresse(email);
        compterCourrier(adresse, ip);
        if (parEmail(adresse).isEmpty()) return;
        String jeton = ajouterJeton("reinitialisation", adresse, null, null, Duration.ofMinutes(30));
        courrier.envoyer(adresse, "Choisis un nouveau mot de passe", """
                Bonjour,

                Pour choisir un nouveau mot de passe, ouvre ce lien, valable 30 minutes :
                %s/compte#reinitialiser=%s

                Si tu n'as rien demandé, ignore ce message : ton mot de passe ne change pas.
                """.formatted(reglages.url(), jeton));
    }

    @Transactional
    public void reinitialiser(String jeton, String nouveau) {
        String empreinte = Alea.empreinte(present(jeton));
        String email = base.sql("""
                        SELECT email FROM auth.jetons
                        WHERE empreinte = ? AND usage = 'reinitialisation' AND expire_le > now() FOR UPDATE""")
                .param(empreinte).query(String.class).optional().orElseThrow(Comptes::lienPerime);
        controlerMotDePasse(nouveau, email);
        Compte compte = parEmail(email).orElseThrow(Comptes::lienPerime);
        base.sql("DELETE FROM auth.jetons WHERE email = ? AND usage = 'reinitialisation'").param(email).update();
        remplacerMotDePasse(compte, nouveau);
    }

    @Transactional
    public void changerMotDePasse(UUID id, String ancien, String nouveau) {
        Compte compte = verifier(id, ancien);
        controlerMotDePasse(nouveau, compte.email());
        remplacerMotDePasse(compte, nouveau);
    }

    Compte changerPseudo(UUID id, String nom) {
        limiteur.compter("pseudo:" + id, 10, Duration.ofHours(1));
        String pseudo = pseudo(nom);
        try {
            base.sql("UPDATE auth.comptes SET nom = ?, pseudo_cle = ? WHERE id = ?")
                    .param(pseudo).param(cle(pseudo)).param(id).update();
        } catch (DuplicateKeyException e) {
            throw pseudoDejaPris();
        }
        return parId(id).orElseThrow(() -> new Erreur(HttpStatus.UNAUTHORIZED, "Compte introuvable."));
    }

    void supprimer(UUID id, String motDePasse) {
        verifier(id, motDePasse);
        base.sql("DELETE FROM auth.comptes WHERE id = ?").param(id).update();
    }

    Optional<Compte> parId(UUID id) {
        return chercher("id", id);
    }

    private Optional<Compte> parEmail(String email) {
        return chercher("email", email);
    }

    private Optional<Compte> chercher(String colonne, Object valeur) {
        return base.sql("SELECT id, email, nom, pseudo_cle, mot_de_passe FROM auth.comptes WHERE " + colonne + " = ?")
                .param(valeur)
                .query((r, n) -> new Compte(r.getObject(1, UUID.class), r.getString(2), r.getString(3), r.getString(4),
                        r.getString(5)))
                .optional();
    }

    private Compte verifier(UUID id, String motDePasse) {
        String cle = "motdepasse:" + id;
        limiteur.compter(cle, 5, Duration.ofMinutes(15));
        Compte compte = parId(id).orElseThrow(() -> new Erreur(HttpStatus.UNAUTHORIZED, "Compte introuvable."));
        if (!correspond(motDePasse, compte.motDePasse())) {
            throw new Erreur(HttpStatus.FORBIDDEN, "Mot de passe actuel incorrect.");
        }
        limiteur.oublier(cle);
        return compte;
    }

    private void remplacerMotDePasse(Compte compte, String nouveau) {
        base.sql("UPDATE auth.comptes SET mot_de_passe = ? WHERE id = ?")
                .param(encodeur.encode(nouveau)).param(compte.id()).update();
        sessions.toutFermer(compte.id());
    }

    private boolean correspond(String motDePasse, String empreinte) {
        // bcrypt ignore tout ce qui dépasse 72 octets : ces mots de passe sont refusés, ici aussi.
        boolean acceptable = motDePasse != null && motDePasse.getBytes(StandardCharsets.UTF_8).length <= 72;
        return encodeur.matches(acceptable ? motDePasse : "", empreinte) && acceptable;
    }

    private String ajouterJeton(String usage, String email, String nom, String motDePasse, Duration duree) {
        String jeton = Alea.jeton();
        base.sql("""
                INSERT INTO auth.jetons (empreinte, usage, email, nom, mot_de_passe, expire_le)
                VALUES (?, ?, ?, ?, ?, ?)""")
                .param(Alea.empreinte(jeton)).param(usage).param(email)
                .param(4, nom, java.sql.Types.VARCHAR).param(5, motDePasse, java.sql.Types.VARCHAR)
                .param(6, OffsetDateTime.now().plus(duree)).update();
        return jeton;
    }

    private void compterCourrier(String adresse, String ip) {
        limiteur.compter("courrier-ip:" + ip, 10, Duration.ofHours(1));
        limiteur.compter("courrier:" + adresse, 3, Duration.ofHours(1));
        limiteur.compter("courrier-total", 200, Duration.ofDays(1)); // Brevo gratuit : 300 par jour
    }

    private void exigerCourrier() {
        if (!courrier.pret()) {
            throw new Erreur(HttpStatus.SERVICE_UNAVAILABLE, "L'envoi d'e-mails n'est pas encore configuré.");
        }
    }

    private static String adresse(String email) {
        String propre = email == null ? "" : email.strip().toLowerCase(Locale.ROOT);
        if (propre.length() > 254 || !EMAIL.matcher(propre).matches()) {
            throw new Erreur(HttpStatus.BAD_REQUEST, "Cette adresse e-mail n'est pas valide.");
        }
        return propre;
    }

    private boolean pseudoPris(String pseudo) {
        return base.sql("SELECT count(*) FROM auth.comptes WHERE pseudo_cle = ?").param(cle(pseudo))
                .query(Long.class).single() > 0;
    }

    private static Erreur pseudoDejaPris() {
        return new Erreur(HttpStatus.CONFLICT, "Ce pseudo est déjà pris. Essaie une variante.");
    }

    private static String pseudo(String nom) {
        String propre = nom == null ? "" : Normalizer.normalize(nom.strip(), Normalizer.Form.NFC);
        if (propre.length() > 12 || !PSEUDO.matcher(cle(propre)).matches()) {
            throw new Erreur(HttpStatus.BAD_REQUEST, "Le pseudo doit faire 3 à 12 lettres, chiffres ou tirets.");
        }
        return propre;
    }

    /** « Zoé » et « zoe » donnent la même clé. */
    private static String cle(String pseudo) {
        return ACCENTS.matcher(Normalizer.normalize(pseudo, Normalizer.Form.NFD)).replaceAll("").toLowerCase(Locale.ROOT);
    }

    private static void controlerMotDePasse(String motDePasse, String email) {
        if (motDePasse == null || motDePasse.length() < 12) {
            throw new Erreur(HttpStatus.BAD_REQUEST, "Le mot de passe doit faire au moins 12 caractères.");
        }
        if (motDePasse.getBytes(StandardCharsets.UTF_8).length > 72) {
            throw new Erreur(HttpStatus.BAD_REQUEST, "Le mot de passe est trop long (72 octets au plus).");
        }
        if (motDePasse.toLowerCase(Locale.ROOT).contains(email.substring(0, email.indexOf('@')))
                && email.indexOf('@') >= 4 || motDePasse.chars().distinct().count() < 5) {
            throw new Erreur(HttpStatus.BAD_REQUEST, "Ce mot de passe est trop facile à deviner.");
        }
    }

    private static String present(String jeton) {
        if (jeton == null || jeton.isBlank()) throw lienPerime();
        return jeton;
    }

    private static Erreur lienPerime() {
        return new Erreur(HttpStatus.BAD_REQUEST, "Ce lien a expiré ou a déjà servi. Refais une demande.");
    }
}
