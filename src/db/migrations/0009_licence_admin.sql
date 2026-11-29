-- Platform admins can see a person's current password (stored encrypted with ENCRYPTION_KEY, alongside the hash
-- that sign-in checks). Only passwords set from now on can be shown. zentra_users is a platform table that the
-- app's restricted login can't read.
ALTER TABLE zentra_users ADD COLUMN IF NOT EXISTS password_enc text;

-- Pausing a licence from a date, optionally resuming on a later date.
ALTER TABLE zentra_tenants ADD COLUMN IF NOT EXISTS paused_from date;
ALTER TABLE zentra_tenants ADD COLUMN IF NOT EXISTS paused_until date;
ALTER TABLE zentra_tenants ADD COLUMN IF NOT EXISTS pause_reason text;
