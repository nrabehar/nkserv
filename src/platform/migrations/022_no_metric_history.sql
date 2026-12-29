-- Les mesures ne sont plus conservées : la courbe en direct vit en mémoire.
DROP TABLE service_metrics;
ALTER TABLE container_counters DROP COLUMN read_bytes;
ALTER TABLE container_counters DROP COLUMN write_bytes;
