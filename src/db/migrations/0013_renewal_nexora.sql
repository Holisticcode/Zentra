-- Custom-date renewals, the Nexora "payment received" copy of each licence payment, and the automatic
-- "make the Zentra payment" to-do.
ALTER TABLE zentra_licence_payments ADD COLUMN IF NOT EXISTS custom_until date;
ALTER TABLE zentra_licence_payments ADD COLUMN IF NOT EXISTS nexora_status text;   -- null = to send, sent, failed, skipped
ALTER TABLE zentra_licence_payments ADD COLUMN IF NOT EXISTS nexora_ref text;
ALTER TABLE zentra_licence_payments ADD COLUMN IF NOT EXISTS nexora_error text;
ALTER TABLE zentra_licence_payments ADD COLUMN IF NOT EXISTS nexora_tries integer NOT NULL DEFAULT 0;
-- Payments made before this change are not sent to Nexora.
UPDATE zentra_licence_payments SET nexora_status = 'skipped' WHERE status = 'paid' AND nexora_status IS NULL;

-- A to-do made by Zentra itself carries a key, so it is made once and closed when the payment comes in.
ALTER TABLE zentra_todos ADD COLUMN IF NOT EXISTS auto_key text;
CREATE UNIQUE INDEX IF NOT EXISTS zentra_todos_auto_key_idx ON zentra_todos (tenant_id, auto_key) WHERE auto_key IS NOT NULL;
