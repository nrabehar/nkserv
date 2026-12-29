-- Page de maintenance personnalisable et identifiant choisi pour le mot de passe des visiteurs.
ALTER TABLE services ADD COLUMN maintenance_title text;
ALTER TABLE services ADD COLUMN maintenance_message text;
ALTER TABLE services ADD COLUMN auth_user text;
