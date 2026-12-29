-- Un compte supprimé garde sa ligne, sans donnée personnelle : la facturation et le journal ne s'effacent pas.
ALTER TABLE users ADD COLUMN deleted_at timestamptz;
