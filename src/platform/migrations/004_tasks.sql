ALTER TABLE services ADD COLUMN release_command text;

CREATE TABLE cron_tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  service_id uuid NOT NULL REFERENCES services(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id),
  name text NOT NULL,
  schedule text NOT NULL,
  command text NOT NULL,
  enabled boolean NOT NULL DEFAULT true,
  last_run timestamptz,
  last_code integer,
  last_output text,
  UNIQUE (service_id, name)
);
CREATE INDEX ON cron_tasks(user_id);
