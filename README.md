# website

mcottavoz : le Super Morpion entre potes et un mur de pixels partagé. Un site React, deux services Spring Boot et une base Postgres.

```
navigateur ── site statique (front/)
                ├── /api/auth/*     → service auth     ── schéma auth    ┐
                └── /api/contenu/*  → service contenu  ── schéma contenu ┴ Postgres (Neon)
```

- **auth** : inscription avec vérification d'e-mail, pseudos uniques, mots de passe (bcrypt), tokens.
- **contenu** : parties à deux et classement Elo, mur de pixels, projets, messages.
- **front** : React et TypeScript, construit avec Vite. `Affiche.tsx` contient la physique des lettres.

## Super Morpion à deux

Le serveur ne garde que la liste des coups. Il rejoue la partie à chaque envoi et refuse les coups interdits.
Les règles existent en deux exemplaires, `Plateau.java` et `regles.ts` : une modification se fait dans les deux.
Le site demande l'état de la partie toutes les 2 secondes, et ralentit quand personne ne touche à la page.
Elo : départ à 1200, coefficient 40 pendant dix parties, puis 20. Après 3 jours sans réponse, l'adversaire peut réclamer la victoire.

## Sécurité

- Mots de passe hachés avec bcrypt (coût 11), 12 caractères au moins, 72 octets au plus.
- Un compte n'existe qu'après vérification de l'adresse. Les liens servent une fois et expirent ; la base ne garde que leur empreinte SHA-256.
- Token d'accès : JWT signé en ES256, 15 minutes. `contenu` le vérifie avec la clé publique de `/api/auth/jwks.json`.
- Session de 30 jours dont le jeton change à chaque renouvellement. Un ancien jeton réutilisé coupe la connexion.
- Cookies `HttpOnly`, `Secure`, `SameSite=Strict`, et contrôle de l'en-tête `Origin` contre le CSRF.
- Tentatives limitées par compte et par adresse IP. Les réponses ne disent pas si une adresse a un compte.

Limite connue : un token d'accès déjà émis reste accepté par `contenu` jusqu'à 15 minutes après une déconnexion.

Redis n'est pas utilisé : chaque service tourne en un seul exemplaire et Postgres garde les sessions et les limites. Il deviendrait utile avec plusieurs exemplaires de `contenu`, dont la limite de débit est en mémoire.

## Lancer en local

```sh
docker compose up --build
```

Le site est sur http://localhost:8080. Pour travailler sur le front avec rechargement automatique, lancer en plus `npm install` puis `npm run dev` dans `front/`. Les liens des e-mails s'affichent avec `docker compose logs auth`, et `admin@exemple.fr` est l'adresse admin.

## Mettre en ligne

Sur Render, **New > Blueprint**, puis ce dépôt. Render demande :

| Variable | Valeur |
| --- | --- |
| `DATABASE_URL` (deux fois) | l'URL `postgresql://...` de Neon |
| `ADMIN_EMAIL` | l'adresse du compte qui gérera le site |
| `BREVO_API_KEY` | une clé API créée dans Brevo |
| `MAIL_EXPEDITEUR` | l'adresse d'expéditeur validée dans Brevo |

Les tables se créent au premier démarrage. Un push sur `main` redéploie le site une fois les tests passés.
