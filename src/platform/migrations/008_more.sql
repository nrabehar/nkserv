-- Accès aux registres d'images privés, un par serveur et par compte.
CREATE TABLE registries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  server text NOT NULL,
  username text NOT NULL,
  password_enc text NOT NULL,
  UNIQUE (user_id, server)
);
-- Vide : sauvegarde de la base. Sinon : archive de ce volume.
ALTER TABLE backups ADD COLUMN volume_id uuid REFERENCES volumes(id) ON DELETE CASCADE;
ALTER TABLE services ADD COLUMN maintenance boolean NOT NULL DEFAULT false;
-- Les autres adresses du service redirigent vers celle-ci.
ALTER TABLE services ADD COLUMN main_domain uuid REFERENCES domains(id) ON DELETE SET NULL;
