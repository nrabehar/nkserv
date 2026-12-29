-- Un domaine est une route : quel conteneur, quel port, quel chemin. Aucun port n'est publié sur le serveur.
ALTER TABLE domains ADD COLUMN unit text;
ALTER TABLE domains ADD COLUMN port integer CHECK (port BETWEEN 1 AND 65535);
ALTER TABLE domains ADD COLUMN path text NOT NULL DEFAULT '/';
ALTER TABLE domains ADD COLUMN internal_path text NOT NULL DEFAULT '/';
ALTER TABLE domains ADD COLUMN strip_path boolean NOT NULL DEFAULT false;
ALTER TABLE domains ADD COLUMN https boolean NOT NULL DEFAULT true;
ALTER TABLE domains ADD COLUMN enabled boolean NOT NULL DEFAULT true;

-- Un même nom peut servir plusieurs chemins.
ALTER TABLE domains DROP CONSTRAINT domains_user_id_hostname_key;
ALTER TABLE domains ADD CONSTRAINT domains_user_route UNIQUE (user_id, hostname, path);
DROP INDEX one_verified_owner;
CREATE UNIQUE INDEX one_verified_route ON domains(hostname, path) WHERE verified;
