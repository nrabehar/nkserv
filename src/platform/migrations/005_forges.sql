CREATE TABLE git_connections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provider text NOT NULL CHECK (provider IN ('github','gitlab')),
  base_url text NOT NULL,
  login text NOT NULL,
  token_enc text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, provider, base_url, login)
);

-- Aperçus : un service éphémère par demande de fusion, rattaché à son service d'origine.
ALTER TABLE services
  ADD COLUMN previews_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN preview_of uuid REFERENCES services(id),
  ADD COLUMN preview_number integer;
CREATE UNIQUE INDEX one_preview_per_request ON services(preview_of, preview_number) WHERE preview_of IS NOT NULL;
