ALTER TABLE services ADD COLUMN replicas int NOT NULL DEFAULT 1 CHECK (replicas BETWEEN 1 AND 5);
-- Mot de passe du site, chiffré ; vide quand le site est ouvert à tous.
ALTER TABLE services ADD COLUMN auth_enc text;
-- Variables partagées par les services d'un projet, chiffrées.
ALTER TABLE projects ADD COLUMN env_enc text;
