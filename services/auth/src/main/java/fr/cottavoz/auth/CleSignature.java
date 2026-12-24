package fr.cottavoz.auth;

import com.nimbusds.jose.jwk.Curve;
import com.nimbusds.jose.jwk.ECKey;
import com.nimbusds.jose.jwk.JWKSet;
import com.nimbusds.jose.jwk.gen.ECKeyGenerator;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.util.Base64;
import java.util.UUID;
import javax.crypto.Cipher;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/**
 * Clé privée qui signe les tokens. Créée au premier usage, elle est gardée en base chiffrée
 * (AES-256-GCM) avec CLE_MAITRE. Les autres services n'en voient que la partie publique.
 */
@Component
class CleSignature {
    private final JdbcClient base;
    private final SecretKeySpec cleMaitre;
    private volatile JWKSet cles;

    CleSignature(JdbcClient base, Reglages reglages) {
        this.base = base;
        this.cleMaitre = new SecretKeySpec(Alea.sha256(reglages.cleMaitre()), "AES");
    }

    JWKSet cles() {
        if (cles == null) {
            synchronized (this) {
                if (cles == null) cles = new JWKSet(charger());
            }
        }
        return cles;
    }

    private ECKey charger() {
        ECKey existante = lire();
        if (existante != null) return existante;
        try {
            ECKey nouvelle = new ECKeyGenerator(Curve.P_256).keyID(UUID.randomUUID().toString()).generate();
            base.sql("INSERT INTO auth.cle_signature (contenu) VALUES (?) ON CONFLICT DO NOTHING")
                    .param(chiffrer(nouvelle.toJSONString())).update();
        } catch (Exception e) {
            throw new IllegalStateException("Impossible de créer la clé de signature", e);
        }
        // Relue depuis la base, au cas où une autre instance l'aurait créée au même moment.
        return lire();
    }

    private ECKey lire() {
        String contenu = base.sql("SELECT contenu FROM auth.cle_signature").query(String.class).optional().orElse(null);
        if (contenu == null) return null;
        try {
            return ECKey.parse(dechiffrer(contenu));
        } catch (Exception e) {
            LoggerFactory.getLogger(CleSignature.class)
                    .warn("CLE_MAITRE a changé : la clé de signature est remplacée et les tokens en cours sont invalidés.");
            base.sql("DELETE FROM auth.cle_signature WHERE contenu = ?").param(contenu).update();
            return null;
        }
    }

    private String chiffrer(String clair) throws GeneralSecurityException {
        byte[] iv = Alea.octets(12);
        byte[] chiffre = chiffrement(Cipher.ENCRYPT_MODE, iv).doFinal(clair.getBytes(StandardCharsets.UTF_8));
        return Base64.getEncoder().encodeToString(
                ByteBuffer.allocate(iv.length + chiffre.length).put(iv).put(chiffre).array());
    }

    private String dechiffrer(String contenu) throws GeneralSecurityException {
        ByteBuffer tampon = ByteBuffer.wrap(Base64.getDecoder().decode(contenu));
        byte[] iv = new byte[12];
        tampon.get(iv);
        byte[] chiffre = new byte[tampon.remaining()];
        tampon.get(chiffre);
        return new String(chiffrement(Cipher.DECRYPT_MODE, iv).doFinal(chiffre), StandardCharsets.UTF_8);
    }

    private Cipher chiffrement(int mode, byte[] iv) throws GeneralSecurityException {
        Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
        c.init(mode, cleMaitre, new GCMParameterSpec(128, iv));
        return c;
    }
}
