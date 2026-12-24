package fr.cottavoz.auth;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.util.Base64;

final class Alea {
    private static final SecureRandom HASARD = new SecureRandom();

    private Alea() {}

    static byte[] octets(int taille) {
        byte[] octets = new byte[taille];
        HASARD.nextBytes(octets);
        return octets;
    }

    /** Un jeton de 256 bits, impossible à deviner. */
    static String jeton() {
        return Base64.getUrlEncoder().withoutPadding().encodeToString(octets(32));
    }

    static byte[] sha256(String texte) {
        try {
            return MessageDigest.getInstance("SHA-256").digest(texte.getBytes(StandardCharsets.UTF_8));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    static String empreinte(String jeton) {
        return Base64.getUrlEncoder().withoutPadding().encodeToString(sha256(jeton));
    }
}
