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

-- Remplissages faits une seule fois, au premier démarrage.
CREATE TABLE IF NOT EXISTS contenu.etapes (nom text PRIMARY KEY);
