-- Optional one-time cost per licence (setup, onboarding...). Blank = none. Added to the first payment, then marked paid.
ALTER TABLE zentra_tenants ADD COLUMN IF NOT EXISTS one_time_cost numeric(12,2);
ALTER TABLE zentra_tenants ADD COLUMN IF NOT EXISTS one_time_label text;
ALTER TABLE zentra_tenants ADD COLUMN IF NOT EXISTS one_time_paid boolean NOT NULL DEFAULT false;
ALTER TABLE zentra_licence_payments ADD COLUMN IF NOT EXISTS one_time_amount numeric(12,2) NOT NULL DEFAULT 0;
