-- Le trafic reçu s'ajoute au trafic envoyé, et les deux entrent dans l'historique par minute.
ALTER TABLE container_counters ADD COLUMN rx_bytes numeric NOT NULL DEFAULT 0;
ALTER TABLE service_metrics ADD COLUMN rx_bytes numeric NOT NULL DEFAULT 0;
ALTER TABLE service_metrics ADD COLUMN tx_bytes numeric NOT NULL DEFAULT 0;
