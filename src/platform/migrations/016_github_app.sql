-- Application GitHub : une connexion désigne une installation, sans jeton enregistré.
ALTER TABLE git_connections
  ADD COLUMN installation_id bigint,
  ALTER COLUMN token_enc DROP NOT NULL,
  ADD CONSTRAINT git_connections_access CHECK (installation_id IS NOT NULL OR token_enc IS NOT NULL);
CREATE INDEX git_connections_installation ON git_connections(installation_id) WHERE installation_id IS NOT NULL;

-- Un jeton d'installation expire en une heure : le service garde la connexion, pas le jeton.
ALTER TABLE services ADD COLUMN git_connection_id uuid REFERENCES git_connections(id) ON DELETE SET NULL;
