CREATE TABLE plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE,
  limits jsonb NOT NULL,
  billed boolean NOT NULL DEFAULT true
);
CREATE TABLE users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL UNIQUE CHECK (email = lower(email)),
  password_hash text NOT NULL,
  role text NOT NULL DEFAULT 'user' CHECK (role IN ('admin','user')),
  plan_id uuid NOT NULL REFERENCES plans(id),
  limit_overrides jsonb NOT NULL DEFAULT '{}',
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended')),
  suspend_reason text,
  totp_secret_enc text,
  totp_enabled boolean NOT NULL DEFAULT false,
  totp_last_step bigint NOT NULL DEFAULT 0,
  balance numeric(20,8) NOT NULL DEFAULT 0,
  balance_base numeric(20,8) NOT NULL DEFAULT 0,
  spend_cap numeric(12,2),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE sessions (
  token_hash text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_seen timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL
);
CREATE INDEX ON sessions(user_id);
CREATE TABLE api_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name text NOT NULL,
  token_hash text NOT NULL UNIQUE,
  scope text NOT NULL CHECK (scope IN ('read','write')),
  expires_at timestamptz NOT NULL,
  last_used timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON api_tokens(user_id);
CREATE TABLE servers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE,
  token_hash text NOT NULL UNIQUE,
  enabled boolean NOT NULL DEFAULT true,
  info jsonb NOT NULL DEFAULT '{}',
  last_seen timestamptz
);
CREATE TABLE projects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id),
  server_id uuid NOT NULL REFERENCES servers(id),
  name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, name)
);
CREATE TABLE services (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES projects(id),
  user_id uuid NOT NULL REFERENCES users(id),
  name text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('image','git','compose','database')),
  config jsonb NOT NULL,
  env_enc text,
  git_token_enc text,
  hook_secret_enc text NOT NULL,
  auto_deploy boolean NOT NULL DEFAULT true,
  cpu numeric(6,2) NOT NULL CHECK (cpu > 0),
  memory_mb integer NOT NULL CHECK (memory_mb >= 32),
  desired text NOT NULL DEFAULT 'running' CHECK (desired IN ('running','stopped')),
  current_deployment uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (project_id, name)
);
CREATE INDEX ON services(user_id);
CREATE TABLE volumes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  service_id uuid NOT NULL REFERENCES services(id),
  user_id uuid NOT NULL REFERENCES users(id),
  name text NOT NULL,
  mount_path text NOT NULL,
  size_mb integer NOT NULL CHECK (size_mb > 0),
  used_mb integer NOT NULL DEFAULT 0,
  UNIQUE (service_id, name)
);
CREATE INDEX ON volumes(user_id);
CREATE TABLE deployments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  service_id uuid NOT NULL REFERENCES services(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id),
  server_id uuid NOT NULL REFERENCES servers(id),
  status text NOT NULL DEFAULT 'queued'
    CHECK (status IN ('queued','building','deploying','live','replaced','failed','canceled')),
  trigger text NOT NULL,
  git_ref text,
  needs_build boolean NOT NULL,
  snapshot jsonb NOT NULL,
  image_mb integer NOT NULL DEFAULT 0,
  image_kept boolean NOT NULL DEFAULT false,
  error text,
  attempt integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  started_at timestamptz,
  finished_at timestamptz
);
CREATE INDEX ON deployments(service_id, created_at DESC);
CREATE INDEX ON deployments(user_id, status);
-- Un seul déploiement actif par service, garanti par la base.
CREATE UNIQUE INDEX one_active_per_service ON deployments(service_id) WHERE status IN ('building','deploying');
CREATE UNIQUE INDEX one_queued_per_service ON deployments(service_id) WHERE status = 'queued';
CREATE TABLE deployment_logs (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  deployment_id uuid NOT NULL REFERENCES deployments(id) ON DELETE CASCADE,
  at timestamptz NOT NULL DEFAULT now(),
  line text NOT NULL
);
CREATE INDEX ON deployment_logs(deployment_id, id);
CREATE TABLE domains (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  service_id uuid NOT NULL REFERENCES services(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id),
  hostname text NOT NULL CHECK (hostname = lower(hostname)),
  platform boolean NOT NULL DEFAULT false,
  verified boolean NOT NULL DEFAULT false,
  token text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, hostname)
);
-- Plusieurs utilisateurs peuvent demander un domaine, un seul peut le prouver.
CREATE UNIQUE INDEX one_verified_owner ON domains(hostname) WHERE verified;
CREATE TABLE webhook_deliveries (
  service_id uuid NOT NULL REFERENCES services(id) ON DELETE CASCADE,
  delivery_id text NOT NULL,
  at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (service_id, delivery_id)
);
CREATE TABLE backups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  service_id uuid NOT NULL REFERENCES services(id),
  user_id uuid NOT NULL REFERENCES users(id),
  size_mb integer NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'running' CHECK (status IN ('running','done','failed')),
  error text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON backups(user_id);

-- Mesure et facturation
CREATE TABLE container_counters (
  container_id text PRIMARY KEY,
  service_id uuid NOT NULL,
  cpu_usec numeric NOT NULL,
  tx_bytes numeric NOT NULL,
  at timestamptz NOT NULL
);
CREATE TABLE usage_open (
  user_id uuid NOT NULL,
  service_id uuid NOT NULL,
  metric text NOT NULL,
  window_start timestamptz NOT NULL,
  quantity numeric NOT NULL,
  PRIMARY KEY (service_id, metric, window_start)
);
CREATE TABLE prices (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  metric text NOT NULL,
  unit_price numeric(20,10) NOT NULL CHECK (unit_price >= 0),
  valid_from timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE usage_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  key text NOT NULL UNIQUE,
  user_id uuid NOT NULL,
  service_id uuid NOT NULL,
  metric text NOT NULL,
  quantity numeric NOT NULL,
  unit_price numeric(20,10) NOT NULL,
  amount numeric(20,8) NOT NULL,
  window_start timestamptz NOT NULL
);
CREATE INDEX ON usage_events(user_id, window_start);
CREATE TABLE ledger (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id),
  kind text NOT NULL CHECK (kind IN ('credit','usage','adjustment')),
  amount numeric(20,8) NOT NULL,
  ref text NOT NULL UNIQUE,
  note text NOT NULL DEFAULT '',
  at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON ledger(user_id, id);
CREATE TABLE notifications (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id),
  dedupe text NOT NULL,
  message text NOT NULL,
  read boolean NOT NULL DEFAULT false,
  at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, dedupe)
);
CREATE TABLE audit_log (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id uuid,
  action text NOT NULL,
  target text,
  ip text,
  detail jsonb NOT NULL DEFAULT '{}',
  at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON audit_log(user_id, id);

-- Lignes jamais modifiées ni supprimées : une correction est une nouvelle ligne.
CREATE FUNCTION forbid_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION '% est en ajout seul', TG_TABLE_NAME; END $$;
CREATE TRIGGER append_only BEFORE UPDATE OR DELETE ON usage_events FOR EACH ROW EXECUTE FUNCTION forbid_change();
CREATE TRIGGER append_only BEFORE UPDATE OR DELETE ON ledger FOR EACH ROW EXECUTE FUNCTION forbid_change();
CREATE TRIGGER append_only BEFORE UPDATE OR DELETE ON audit_log FOR EACH ROW EXECUTE FUNCTION forbid_change();
CREATE TRIGGER append_only BEFORE UPDATE OR DELETE ON prices FOR EACH ROW EXECUTE FUNCTION forbid_change();
