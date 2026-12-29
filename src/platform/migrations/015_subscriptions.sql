-- Abonnement au mois à la place du solde et de la consommation facturée.
ALTER TABLE plans
  ADD COLUMN price numeric(14,2) NOT NULL DEFAULT 0 CHECK (price >= 0),
  ADD COLUMN offered boolean NOT NULL DEFAULT true;
UPDATE plans SET price = 60000 WHERE name = 'Pro';
UPDATE plans SET limits = limits - 'buildMinutes' - 'egressGb';
ALTER TABLE plans DROP COLUMN billed;

-- Sans date de fin, l'offre ne s'arrête pas : offre gratuite ou accordée par l'administrateur.
ALTER TABLE users ADD COLUMN paid_until timestamptz;
UPDATE users SET limit_overrides = limit_overrides - 'buildMinutes' - 'egressGb';
UPDATE users SET status = 'active', suspend_reason = NULL
  WHERE suspend_reason IN ('Solde épuisé', 'Plafond de dépense atteint', 'Trafic sortant du mois épuisé');
ALTER TABLE users DROP COLUMN balance, DROP COLUMN balance_base, DROP COLUMN spend_cap;

ALTER TABLE payment_requests
  ADD COLUMN plan_id uuid REFERENCES plans(id),
  ADD COLUMN months integer CHECK (months BETWEEN 1 AND 12),
  ADD COLUMN paid_until timestamptz;

-- Trafic et minutes de build, mesurés pour l'administrateur.
CREATE TABLE usage_daily (
  user_id uuid NOT NULL,
  service_id uuid NOT NULL,
  metric text NOT NULL,
  day date NOT NULL,
  quantity numeric NOT NULL,
  PRIMARY KEY (service_id, metric, day)
);
CREATE INDEX ON usage_daily(user_id, day);
INSERT INTO usage_daily
  SELECT user_id, service_id, metric, window_start::date, sum(quantity) FROM usage_events
  WHERE metric IN ('egress_gb', 'build_minutes') GROUP BY 1, 2, 3, 4;
DROP TABLE usage_events, usage_open, ledger, prices;
