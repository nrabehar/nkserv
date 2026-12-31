-- Redirections de chemins d'un service : [{ from, to, permanent }].
ALTER TABLE services ADD COLUMN redirects jsonb NOT NULL DEFAULT '[]';
