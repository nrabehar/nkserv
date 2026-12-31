-- Une connexion peut venir d'une autre application GitHub que celle de la plateforme, avec ses propres clés chiffrées.
ALTER TABLE git_connections ADD COLUMN app_enc text;
