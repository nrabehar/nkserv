ALTER TABLE projects ADD COLUMN tags text[] NOT NULL DEFAULT '{}';

-- Certificat fourni par le propriétaire du domaine ; sans lui, Let's Encrypt s'en charge.
ALTER TABLE domains ADD COLUMN cert_pem text;
ALTER TABLE domains ADD COLUMN key_enc text;
ALTER TABLE domains ADD COLUMN cert_expires_at timestamptz;
