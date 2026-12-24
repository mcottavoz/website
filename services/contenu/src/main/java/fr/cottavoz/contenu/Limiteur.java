package fr.cottavoz.contenu;

import java.time.Duration;
import java.util.ArrayDeque;
import java.util.HashMap;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;

/** Limite de débit en mémoire : elle suffit tant que le service tourne en un seul exemplaire. */
@Component
class Limiteur {
    private final Map<String, ArrayDeque<Long>> passages = new HashMap<>();

    synchronized void compter(String cle, int max, Duration periode) {
        long maintenant = System.nanoTime();
        if (passages.size() > 5000) passages.clear();
        ArrayDeque<Long> file = passages.computeIfAbsent(cle, k -> new ArrayDeque<>());
        while (!file.isEmpty() && maintenant - file.peek() > periode.toNanos()) file.poll();
        if (file.size() >= max) {
            throw new Erreur(HttpStatus.TOO_MANY_REQUESTS, "Doucement : attends un peu avant de recommencer.");
        }
        file.add(maintenant);
    }
}
