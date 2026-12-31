-- Fichiers de configuration posés dans le conteneur avant son démarrage, chiffrés comme les variables.
ALTER TABLE services ADD COLUMN files_enc text;
