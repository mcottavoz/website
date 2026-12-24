# website

Un mur de pixels partagé : Flask sur Render, Postgres sur Neon.

## Mettre en ligne

Sur Render, **New > Web Service**, puis choisir ce dépôt.

| Réglage | Valeur |
| --- | --- |
| Build | `pip install -r requirements.txt` |
| Start | `gunicorn app:app` |
| Formule | Free |
| Variable `DATABASE_URL` | l'URL `postgresql://...` donnée par Neon |

Si le service est en mode Docker, Render utilise le `Dockerfile` à la racine
(chemin `./Dockerfile`) et il n'y a ni Build ni Start à remplir.

Les tables sont créées à la première visite. Chaque push sur `main` redéploie le site.

## Lancer en local

```sh
pip install -r requirements.txt
export DATABASE_URL="postgresql://..."
flask run --debug
```

## Fichiers

- `app.py` : routes, accès à la base, limite de débit
- `templates/index.html`, `static/` : la page
- `render.yaml` : les réglages Render, pour un déploiement par Blueprint

Le mur est public : toute personne qui a l'adresse peut dessiner.
Pour le remettre à zéro, exécuter `DROP TABLE pixels;` dans le SQL Editor de Neon,
puis redémarrer le service Render.
