# website

Portfolio de Maxime Cottavoz : un site statique, deux services Spring Boot et une base Postgres.

```
navigateur ── site statique (front/)
                ├── /api/auth/*     → service auth     ── schéma auth    ┐
                └── /api/contenu/*  → service contenu  ── schéma contenu ┴ Postgres (Neon)
```

- **auth** : inscription avec vérification d'e-mail, connexion, mots de passe (bcrypt), tokens.
- **contenu** : projets, messages, mur de pixels, bilan du Super Morpion.
- **front** : HTML, CSS et JavaScript, sans étape de construction.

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

Le site est sur http://localhost:8080. Les liens des e-mails s'affichent avec `docker compose logs auth`, et `admin@exemple.fr` est l'adresse admin.

## Mettre en ligne

Sur Render, **New > Blueprint**, puis ce dépôt. Render demande :

| Variable | Valeur |
| --- | --- |
| `DATABASE_URL` (deux fois) | l'URL `postgresql://...` de Neon |
| `ADMIN_EMAIL` | l'adresse du compte qui gérera le site |
| `BREVO_API_KEY` | une clé API créée dans Brevo |
| `MAIL_EXPEDITEUR` | l'adresse d'expéditeur validée dans Brevo |

Les tables se créent au premier démarrage. Un push sur `main` redéploie le site une fois les tests passés.
