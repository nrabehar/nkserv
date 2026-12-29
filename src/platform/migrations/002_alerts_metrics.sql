ALTER TABLE users ADD COLUMN alert_email boolean NOT NULL DEFAULT false, ADD COLUMN alert_webhook_enc text;

-- Une ligne par conteneur et par minute : les sommes permettent d'en tirer la moyenne.
CREATE TABLE service_metrics (
  service_id uuid NOT NULL REFERENCES services(id) ON DELETE CASCADE,
  container_id text NOT NULL,
  at timestamptz NOT NULL,
  cpu real NOT NULL,
  memory_mb real NOT NULL,
  n integer NOT NULL,
  PRIMARY KEY (service_id, container_id, at)
);
CREATE INDEX ON service_metrics(at);
