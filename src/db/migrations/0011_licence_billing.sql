-- Licence billing: how each company pays (frequency, price per frequency, bank details) and a record of every payment.
-- zentra_licence_payments is a platform table: it is keyed by licence_id (not tenant_id) so the restricted app login never sees it.
ALTER TABLE zentra_tenants ADD COLUMN IF NOT EXISTS billing_frequency text NOT NULL DEFAULT 'monthly';
ALTER TABLE zentra_tenants ADD COLUMN IF NOT EXISTS billing_currency text NOT NULL DEFAULT 'INR';
ALTER TABLE zentra_tenants ADD COLUMN IF NOT EXISTS price_monthly numeric(12,2);
ALTER TABLE zentra_tenants ADD COLUMN IF NOT EXISTS price_quarterly numeric(12,2);
ALTER TABLE zentra_tenants ADD COLUMN IF NOT EXISTS price_yearly numeric(12,2);
ALTER TABLE zentra_tenants ADD COLUMN IF NOT EXISTS price_five_year numeric(12,2);
ALTER TABLE zentra_tenants ADD COLUMN IF NOT EXISTS bank_details text;

CREATE TABLE IF NOT EXISTS zentra_licence_payments (
  id text PRIMARY KEY,
  licence_id integer NOT NULL REFERENCES zentra_tenants(id) ON DELETE CASCADE,
  frequency text NOT NULL,                 -- monthly | quarterly | yearly | five_year
  months integer NOT NULL,
  amount numeric(12,2) NOT NULL,
  currency text NOT NULL,
  method text NOT NULL DEFAULT 'cashfree', -- cashfree | bank | cash | upi | other
  status text NOT NULL DEFAULT 'pending',  -- pending | paid
  reference text,
  link_id text,
  link_url text,
  note text,
  recorded_by text,
  period_from date,
  period_to date,
  paid_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS zentra_licence_payments_link ON zentra_licence_payments (link_id) WHERE link_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS zentra_licence_payments_licence ON zentra_licence_payments (licence_id, created_at DESC);
