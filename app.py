import os
import threading
import time
from collections import defaultdict, deque

import psycopg
from flask import Flask, jsonify, render_template, request
from psycopg_pool import ConnectionPool, PoolTimeout

LARGEUR, HAUTEUR, NB_COULEURS = 48, 32, 12
MAX_CASES = 64  # cases par envoi
MAX_ENVOIS, FENETRE = 40, 10  # envois autorisés par visiteur, en secondes

app = Flask(__name__)
app.config["MAX_CONTENT_LENGTH"] = 16 * 1024

_verrou = threading.Lock()
_pool = None
_envois = defaultdict(deque)


class BaseAbsente(Exception):
    pass


def dessin_initial():
    """Le premier dessin du mur : BONJOUR au-dessus de collines."""
    lettres = {
        "B": "11110 10001 11110 10001 10001 11110",
        "O": "01110 10001 10001 10001 10001 01110",
        "N": "10001 11001 10101 10011 10001 10001",
        "J": "00111 00010 00010 00010 10010 01100",
        "U": "10001 10001 10001 10001 10001 01110",
        "R": "11110 10001 10001 11110 10010 10001",
    }
    cases = {}
    for x in range(LARGEUR):
        fond = 23 + abs((x % 32) - 16) // 4
        avant = 27 + abs(((x + 10) % 28) - 14) // 5
        for y in range(fond, HAUTEUR):
            cases[x, y] = 6 if y < avant else 7
    for x in range(LARGEUR):
        for y in range(14, 23 + 5):
            if (x - 35) ** 2 + (y - 22) ** 2 <= 30 and (x, y) not in cases:
                cases[x, y] = 3
    for i, lettre in enumerate("BONJOUR"):
        for y, ligne in enumerate(lettres[lettre].split()):
            for x, bit in enumerate(ligne):
                if bit == "1":
                    cases[4 + i * 6 + x, 5 + y] = [1, 2, 4, 8, 9, 10, 1][i]
    return [(x, y, c) for (x, y), c in cases.items()]


def pool():
    """Ouvre la connexion et crée les tables à la première requête."""
    global _pool
    if _pool:
        return _pool
    with _verrou:
        if _pool:
            return _pool
        url = os.environ.get("DATABASE_URL")
        if not url:
            raise BaseAbsente
        # min_size=0 : aucune connexion gardée au repos, Neon peut s'endormir.
        p = ConnectionPool(
            url, min_size=0, max_size=5, max_idle=60, timeout=20,
            check=ConnectionPool.check_connection, open=True,
        )
        try:
            with p.connection() as c:
                c.execute(
                    "CREATE TABLE IF NOT EXISTS pixels ("
                    " x smallint, y smallint, couleur smallint NOT NULL,"
                    " PRIMARY KEY (x, y))"
                )
                c.execute(
                    "CREATE TABLE IF NOT EXISTS compteurs ("
                    " nom text PRIMARY KEY, valeur bigint NOT NULL)"
                )
                if not c.execute("SELECT 1 FROM pixels LIMIT 1").fetchone():
                    with c.cursor() as cur:
                        cur.executemany(
                            "INSERT INTO pixels VALUES (%s, %s, %s)"
                            " ON CONFLICT DO NOTHING",
                            dessin_initial(),
                        )
        except Exception:
            p.close()
            raise
        _pool = p
        return p


def compter(c, nom, n):
    c.execute(
        "INSERT INTO compteurs VALUES (%s, %s) ON CONFLICT (nom)"
        " DO UPDATE SET valeur = compteurs.valeur + EXCLUDED.valeur",
        (nom, n),
    )


def trop_rapide(ip):
    maintenant = time.monotonic()
    with _verrou:
        if len(_envois) > 5000:
            _envois.clear()
        file = _envois[ip]
        while file and maintenant - file[0] > FENETRE:
            file.popleft()
        if len(file) >= MAX_ENVOIS:
            return True
        file.append(maintenant)
        return False


@app.errorhandler(BaseAbsente)
def base_absente(_):
    return jsonify(erreur="La variable DATABASE_URL n'est pas définie sur Render."), 503


@app.errorhandler(psycopg.Error)
@app.errorhandler(PoolTimeout)
def base_injoignable(e):
    app.logger.error("Base injoignable : %s", type(e).__name__)
    return jsonify(erreur="La base ne répond pas pour l'instant."), 503


@app.get("/")
def accueil():
    return render_template("index.html", largeur=LARGEUR, hauteur=HAUTEUR)


@app.get("/sante")
def sante():
    # Ne touche pas à la base, pour ne pas la réveiller à chaque contrôle.
    return "ok"


@app.get("/api/mur")
def lire_mur():
    with pool().connection() as c:
        if request.args.get("visite"):
            compter(c, "visites", 1)
        debut = time.perf_counter()
        lignes = c.execute("SELECT x, y, couleur FROM pixels").fetchall()
        ms = (time.perf_counter() - debut) * 1000
        compteurs = dict(c.execute("SELECT nom, valeur FROM compteurs").fetchall())
    grille = ["0"] * (LARGEUR * HAUTEUR)
    for x, y, couleur in lignes:
        grille[y * LARGEUR + x] = format(couleur, "x")
    return jsonify(
        grille="".join(grille), ms=round(ms, 1),
        visites=compteurs.get("visites", 0), poses=compteurs.get("poses", 0),
    )


@app.post("/api/pixels")
def poser():
    ip = request.headers.get("X-Forwarded-For", request.remote_addr or "").split(",")[0]
    if trop_rapide(ip):
        return jsonify(erreur="Doucement : attends quelques secondes."), 429

    def entier(v, maxi):
        return type(v) is int and 0 <= v < maxi

    corps = request.get_json(silent=True)
    corps = corps if isinstance(corps, dict) else {}
    couleur, cases = corps.get("couleur"), corps.get("cases")
    if (
        not entier(couleur, NB_COULEURS)
        or not isinstance(cases, list)
        or not 1 <= len(cases) <= MAX_CASES
        or not all(
            isinstance(k, list) and len(k) == 2
            and entier(k[0], LARGEUR) and entier(k[1], HAUTEUR)
            for k in cases
        )
    ):
        return jsonify(erreur="Pixels invalides."), 400

    # Tri : deux envois simultanés verrouillent les lignes dans le même ordre.
    uniques = sorted({tuple(k) for k in cases})
    with pool().connection() as c:
        with c.cursor() as cur:
            cur.executemany(
                "INSERT INTO pixels VALUES (%s, %s, %s) ON CONFLICT (x, y)"
                " DO UPDATE SET couleur = EXCLUDED.couleur",
                [(x, y, couleur) for x, y in uniques],
            )
        compter(c, "poses", len(uniques))
    return jsonify(ok=True)
