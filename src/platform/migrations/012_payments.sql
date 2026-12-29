-- Réglages de la plateforme modifiables depuis l'interface.
CREATE TABLE settings (
  key text PRIMARY KEY,
  value jsonb NOT NULL
);

-- Paiement envoyé hors ligne (mobile money, virement…), crédité après vérification par un administrateur.
CREATE TABLE payment_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id),
  method text NOT NULL,
  amount numeric(20,8) NOT NULL CHECK (amount > 0),
  reference text NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  decided_at timestamptz,
  decided_by uuid
);
-- Un même reçu ne sert qu'une fois ; un refus permet de le déclarer à nouveau.
CREATE UNIQUE INDEX payment_reference ON payment_requests (method, lower(reference)) WHERE status <> 'rejected';
