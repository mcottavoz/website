CREATE SCHEMA IF NOT EXISTS contenu;

CREATE TABLE IF NOT EXISTS contenu.projets (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  titre text NOT NULL,
  resume text NOT NULL,
  technos text NOT NULL,
  lien text,
  demo text,
  ordre int NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS contenu.messages (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  nom text NOT NULL,
  email text NOT NULL,
  message text NOT NULL,
  lu boolean NOT NULL DEFAULT false,
  recu_le timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS contenu.pixels (
  x smallint,
  y smallint,
  couleur smallint NOT NULL,
  auteur uuid,
  PRIMARY KEY (x, y)
);

CREATE TABLE IF NOT EXISTS contenu.parties (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  compte uuid NOT NULL,
  resultat text NOT NULL CHECK (resultat IN ('gagne', 'perdu', 'nul')),
  niveau text NOT NULL,
  jouee_le timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS parties_compte ON contenu.parties (compte);

-- Joueurs des parties à deux, avec leur classement Elo.
CREATE TABLE IF NOT EXISTS contenu.joueurs (
  compte uuid PRIMARY KEY,
  pseudo text NOT NULL,
  elo int NOT NULL DEFAULT 1200,
  parties int NOT NULL DEFAULT 0,
  parti boolean NOT NULL DEFAULT false
);

-- La liste des coups suffit à retrouver toute la partie.
CREATE TABLE IF NOT EXISTS contenu.matchs (
  id text PRIMARY KEY,
  createur uuid NOT NULL REFERENCES contenu.joueurs (compte),
  x uuid REFERENCES contenu.joueurs (compte),
  o uuid REFERENCES contenu.joueurs (compte),
  coups text NOT NULL DEFAULT '',
  resultat text CHECK (resultat IN ('X', 'O', 'nul')),
  fin text CHECK (fin IN ('jeu', 'abandon', 'temps')),
  gain_x int,
  gain_o int,
  cree_le timestamptz NOT NULL DEFAULT now(),
  joue_le timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS matchs_createur ON contenu.matchs (createur);
CREATE INDEX IF NOT EXISTS matchs_x ON contenu.matchs (x);
CREATE INDEX IF NOT EXISTS matchs_o ON contenu.matchs (o);

-- Remplissages faits une seule fois, au premier démarrage.
CREATE TABLE IF NOT EXISTS contenu.etapes (nom text PRIMARY KEY);
