ALTER TABLE sessions
  ADD COLUMN id uuid NOT NULL DEFAULT gen_random_uuid() UNIQUE,
  ADD COLUMN user_agent text,
  ADD COLUMN ip text;

ALTER TABLE services
  ADD COLUMN sleep_after_minutes integer,
  ADD COLUMN asleep boolean NOT NULL DEFAULT false,
  ADD COLUMN last_activity timestamptz NOT NULL DEFAULT now();
