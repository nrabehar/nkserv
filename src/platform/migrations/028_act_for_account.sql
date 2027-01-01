-- Un administrateur gère le compte d'un autre depuis sa propre session.
ALTER TABLE sessions ADD COLUMN acting_as uuid REFERENCES users(id) ON DELETE SET NULL;
-- Le compte concerné, quand l'auteur de l'action est quelqu'un d'autre.
ALTER TABLE audit_log ADD COLUMN account_id uuid;
CREATE INDEX ON audit_log(account_id, id) WHERE account_id IS NOT NULL;
