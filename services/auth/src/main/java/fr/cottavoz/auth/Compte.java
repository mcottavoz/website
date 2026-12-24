package fr.cottavoz.auth;

import java.util.UUID;

record Compte(UUID id, String email, String nom, String pseudoCle, String motDePasse) {

    /** L'admin est le compte dont l'adresse, vérifiée à l'inscription, est ADMIN_EMAIL. */
    String role(Reglages reglages) {
        return email.equalsIgnoreCase(reglages.adminEmail().strip()) ? "ADMIN" : "MEMBRE";
    }
}
