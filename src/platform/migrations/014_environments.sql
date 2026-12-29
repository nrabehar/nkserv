-- Projet, puis environnement, puis service. L'environnement de production porte l'identifiant du projet :
-- les réseaux déjà créés sur les serveurs restent les bons.
CREATE TABLE environments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  name text NOT NULL,
  is_default boolean NOT NULL DEFAULT false,
  env_enc text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (project_id, name),
  UNIQUE (id, project_id)
);
INSERT INTO environments(id, project_id, name, is_default, created_at)
  SELECT id, id, 'production', true, created_at FROM projects;

ALTER TABLE services ADD COLUMN environment_id uuid;
UPDATE services SET environment_id = project_id;
ALTER TABLE services
  ALTER COLUMN environment_id SET NOT NULL,
  ADD FOREIGN KEY (environment_id, project_id) REFERENCES environments(id, project_id),
  DROP CONSTRAINT services_project_id_name_key,
  ADD UNIQUE (environment_id, name);
