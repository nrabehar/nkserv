-- Réglages de la plateforme saisis dans l'interface, chiffrés. Pour l'instant : le jeton du dépôt des versions.
CREATE TABLE platform_settings (
  key text PRIMARY KEY,
  value_enc text NOT NULL
);
