-- Un projet reste à son propriétaire, qui paie ; des membres y accèdent avec un rôle limité.
CREATE TABLE project_members (
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('viewer','developer')),
  PRIMARY KEY (project_id, user_id)
);
CREATE INDEX ON project_members(user_id);
