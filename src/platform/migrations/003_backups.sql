ALTER TABLE users ADD COLUMN backup_target_enc text;
ALTER TABLE services
  ADD COLUMN backup_every_hours integer CHECK (backup_every_hours >= 1),
  ADD COLUMN backup_keep integer NOT NULL DEFAULT 7 CHECK (backup_keep >= 1);
-- Copie hors du serveur : NULL sans destination, sinon son adresse et l'éventuelle erreur d'envoi.
ALTER TABLE backups ADD COLUMN offsite_key text, ADD COLUMN offsite_error text;
