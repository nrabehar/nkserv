-- Lecture et écriture sur disque, suivies comme le réseau.
ALTER TABLE container_counters ADD COLUMN read_bytes numeric NOT NULL DEFAULT 0;
ALTER TABLE container_counters ADD COLUMN write_bytes numeric NOT NULL DEFAULT 0;
ALTER TABLE service_metrics ADD COLUMN read_bytes numeric NOT NULL DEFAULT 0;
ALTER TABLE service_metrics ADD COLUMN write_bytes numeric NOT NULL DEFAULT 0;
