CREATE SCHEMA IF NOT EXISTS auth;

CREATE TABLE IF NOT EXISTS auth.comptes (
  id uuid PRIMARY KEY,
  email text NOT NULL UNIQUE,
  nom text NOT NULL,
  mot_de_passe text NOT NULL,
  cree_le timestamptz NOT NULL DEFAULT now()
);

-- Pseudo en minuscules et sans accents : deux comptes ne peuvent pas avoir le même.
-- Vide pour les comptes d'avant cette règle, qui en choisissent un à leur prochaine visite.
ALTER TABLE auth.comptes ADD COLUMN IF NOT EXISTS pseudo_cle text UNIQUE;

-- Jetons envoyés par e-mail. Seule leur empreinte SHA-256 est gardée.
-- Pour une inscription, le compte n'existe qu'une fois le jeton utilisé.
CREATE TABLE IF NOT EXISTS auth.jetons (
  empreinte text PRIMARY KEY,
  usage text NOT NULL,
  email text NOT NULL,
  nom text,
  mot_de_passe text,
  expire_le timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS jetons_email ON auth.jetons (email);

-- Une famille = une connexion. Chaque renouvellement ajoute une ligne et marque l'ancienne.
CREATE TABLE IF NOT EXISTS auth.sessions (
  empreinte text PRIMARY KEY,
  famille uuid NOT NULL,
  compte uuid NOT NULL REFERENCES auth.comptes (id) ON DELETE CASCADE,
  expire_le timestamptz NOT NULL,
  remplacee_le timestamptz
);
CREATE INDEX IF NOT EXISTS sessions_famille ON auth.sessions (famille);
CREATE INDEX IF NOT EXISTS sessions_compte ON auth.sessions (compte);

CREATE TABLE IF NOT EXISTS auth.tentatives (
  cle text NOT NULL,
  faite_le timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS tentatives_cle ON auth.tentatives (cle, faite_le);

-- Clé de signature des tokens, chiffrée avec CLE_MAITRE.
CREATE TABLE IF NOT EXISTS auth.cle_signature (
  unique_ligne boolean PRIMARY KEY DEFAULT true CHECK (unique_ligne),
  contenu text NOT NULL
);
