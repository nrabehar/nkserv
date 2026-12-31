-- Plusieurs applications GitHub reprises peuvent être installées sur le même compte, chacune avec ses dépôts.
ALTER TABLE git_connections ADD COLUMN app_name text NOT NULL DEFAULT '';
UPDATE git_connections SET app_name = id::text WHERE app_enc IS NOT NULL;
ALTER TABLE git_connections DROP CONSTRAINT git_connections_user_id_provider_base_url_login_key;
ALTER TABLE git_connections ADD UNIQUE (user_id, provider, base_url, login, app_name);
