-- Fichiers lus dans le dépôt d'un service Compose, relus à chaque déploiement.
ALTER TABLE services ADD COLUMN repository_files_enc text;
