-- Zentra multi-company (SaaS) structure.
--
-- Every company is a licence (zentra_tenants). Every row of company data carries tenant_id and is
-- protected by PostgreSQL row-level security: the app's restricted database role can only see or
-- write rows whose tenant_id matches the company of the signed-in user (app.tenant_id, set per
-- request inside a transaction). With no company set, it sees nothing and cannot write anything.
--
-- An existing single-company database becomes licence #1, keeping all its data.

-- ------------------------------------------------------------------ platform tables (no company data)
CREATE TABLE IF NOT EXISTS zentra_tenants (
  id            serial PRIMARY KEY,
  name          text NOT NULL,
  licence_key   text NOT NULL UNIQUE,
  country       text NOT NULL DEFAULT 'Australia',
  plan          text NOT NULL DEFAULT 'Starter',
  max_users     integer NOT NULL DEFAULT 5 CHECK (max_users > 0),
  valid_until   date NOT NULL,
  status        text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended')),
  notes         text,
  public_id     text NOT NULL UNIQUE,   -- used in public links (email logo)
  webhook_token text NOT NULL UNIQUE,   -- secret part of this company's Meta/Google webhook URLs
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS zentra_platform_admins (
  id              text PRIMARY KEY,
  name            text NOT NULL,
  email           text NOT NULL,
  password_hash   text NOT NULL,
  active          boolean NOT NULL DEFAULT true,
  session_version integer NOT NULL DEFAULT 1,
  last_login_at   timestamptz,
  created_at      timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS zentra_platform_admins_email_uq ON zentra_platform_admins (lower(email));

CREATE TABLE IF NOT EXISTS zentra_audit_log (
  id         bigserial PRIMARY KEY,
  at         timestamptz NOT NULL DEFAULT now(),
  actor      text NOT NULL,
  action     text NOT NULL,
  tenant_id  integer REFERENCES zentra_tenants(id) ON DELETE SET NULL,
  detail     text
);
CREATE INDEX IF NOT EXISTS zentra_audit_tenant_idx ON zentra_audit_log (tenant_id, at DESC);

-- ------------------------------------------------------------------ existing data becomes licence #1
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM zentra_settings) OR EXISTS (SELECT 1 FROM zentra_contacts) OR EXISTS (SELECT 1 FROM zentra_team_members) THEN
    INSERT INTO zentra_tenants (id, name, licence_key, plan, max_users, valid_until, public_id, webhook_token, notes)
    VALUES (
      1,
      coalesce((SELECT company_name FROM zentra_settings ORDER BY id LIMIT 1), 'My company'),
      'ZN-' || upper(substr(md5(random()::text), 1, 4)) || '-' || upper(substr(md5(random()::text), 1, 4)) || '-' || upper(substr(md5(random()::text), 1, 4)),
      'Custom', 25, (current_date + interval '10 years')::date,
      replace(gen_random_uuid()::text, '-', ''),
      replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', ''),
      'Created from the original single-company workspace'
    )
    ON CONFLICT (id) DO NOTHING;
    PERFORM setval(pg_get_serial_sequence('zentra_tenants', 'id'), (SELECT max(id) FROM zentra_tenants));
  END IF;
END $$;

-- ------------------------------------------------------------------ tenant_id on every company table
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['settings','team_members','contacts','notes','activities','email_templates','email_logs','sync_events','webhook_logs'] LOOP
    EXECUTE format('ALTER TABLE zentra_%s ADD COLUMN IF NOT EXISTS tenant_id integer', t);
    EXECUTE format('UPDATE zentra_%s SET tenant_id = 1 WHERE tenant_id IS NULL', t);
    -- New rows get the current company automatically; with no company set the insert fails.
    EXECUTE format($f$ALTER TABLE zentra_%s ALTER COLUMN tenant_id SET DEFAULT nullif(current_setting('app.tenant_id', true), '')::integer$f$, t);
    EXECUTE format('ALTER TABLE zentra_%s ALTER COLUMN tenant_id SET NOT NULL', t);
    EXECUTE format('ALTER TABLE zentra_%1$s ADD CONSTRAINT zentra_%1$s_tenant_fk FOREIGN KEY (tenant_id) REFERENCES zentra_tenants(id) ON DELETE CASCADE', t);
  END LOOP;
END $$;

-- Settings: one row per company instead of a single row with id = 1.
ALTER TABLE zentra_settings DROP CONSTRAINT IF EXISTS zentra_settings_pkey;
ALTER TABLE zentra_settings DROP COLUMN IF EXISTS id;
ALTER TABLE zentra_settings ADD PRIMARY KEY (tenant_id);

-- Team members can now sign in.
ALTER TABLE zentra_team_members
  ADD COLUMN IF NOT EXISTS role text NOT NULL DEFAULT 'member',
  ADD COLUMN IF NOT EXISTS can_login boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS password_hash text,
  ADD COLUMN IF NOT EXISTS session_version integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS last_login_at timestamptz;
ALTER TABLE zentra_team_members ADD CONSTRAINT zentra_team_members_role_chk CHECK (role IN ('owner', 'admin', 'member'));
-- A sign-in email belongs to exactly one person on the whole platform.
CREATE UNIQUE INDEX zentra_team_login_email_uq ON zentra_team_members (lower(email)) WHERE can_login;

-- ------------------------------------------------------------------ links can never cross companies
-- Composite keys: a note, call or email can only point at a contact of the SAME company,
-- and a contact can only be owned by a team member of the same company.
ALTER TABLE zentra_contacts ADD CONSTRAINT zentra_contacts_tenant_id_uq UNIQUE (tenant_id, id);
ALTER TABLE zentra_team_members ADD CONSTRAINT zentra_team_members_tenant_id_uq UNIQUE (tenant_id, id);

ALTER TABLE zentra_contacts DROP CONSTRAINT IF EXISTS zentra_contacts_owner_id_zentra_team_members_id_fk;
ALTER TABLE zentra_activities DROP CONSTRAINT IF EXISTS zentra_activities_contact_id_zentra_contacts_id_fk;
ALTER TABLE zentra_notes DROP CONSTRAINT IF EXISTS zentra_notes_contact_id_zentra_contacts_id_fk;
ALTER TABLE zentra_email_logs DROP CONSTRAINT IF EXISTS zentra_email_logs_contact_id_zentra_contacts_id_fk;
ALTER TABLE zentra_sync_events DROP CONSTRAINT IF EXISTS zentra_sync_events_contact_id_zentra_contacts_id_fk;

ALTER TABLE zentra_contacts ADD CONSTRAINT zentra_contacts_owner_fk
  FOREIGN KEY (tenant_id, owner_id) REFERENCES zentra_team_members (tenant_id, id) ON DELETE SET NULL (owner_id);
ALTER TABLE zentra_activities ADD CONSTRAINT zentra_activities_contact_fk
  FOREIGN KEY (tenant_id, contact_id) REFERENCES zentra_contacts (tenant_id, id) ON DELETE CASCADE;
ALTER TABLE zentra_notes ADD CONSTRAINT zentra_notes_contact_fk
  FOREIGN KEY (tenant_id, contact_id) REFERENCES zentra_contacts (tenant_id, id) ON DELETE CASCADE;
ALTER TABLE zentra_email_logs ADD CONSTRAINT zentra_email_logs_contact_fk
  FOREIGN KEY (tenant_id, contact_id) REFERENCES zentra_contacts (tenant_id, id) ON DELETE SET NULL (contact_id);
ALTER TABLE zentra_sync_events ADD CONSTRAINT zentra_sync_events_contact_fk
  FOREIGN KEY (tenant_id, contact_id) REFERENCES zentra_contacts (tenant_id, id) ON DELETE CASCADE;

-- Uniqueness is per company now.
ALTER TABLE zentra_contacts DROP CONSTRAINT IF EXISTS zentra_contacts_meta_lead_id_unique;
ALTER TABLE zentra_contacts DROP CONSTRAINT IF EXISTS zentra_contacts_google_lead_id_unique;
ALTER TABLE zentra_contacts ADD CONSTRAINT zentra_contacts_meta_lead_uq UNIQUE (tenant_id, meta_lead_id);
ALTER TABLE zentra_contacts ADD CONSTRAINT zentra_contacts_google_lead_uq UNIQUE (tenant_id, google_lead_id);
ALTER TABLE zentra_email_templates DROP CONSTRAINT IF EXISTS zentra_email_templates_trigger_stage_unique;
ALTER TABLE zentra_email_templates ADD CONSTRAINT zentra_email_templates_stage_uq UNIQUE (tenant_id, trigger_stage);

-- Indexes lead with the company.
DROP INDEX IF EXISTS zentra_contacts_stage_idx, zentra_contacts_follow_idx, zentra_contacts_created_idx,
  zentra_contacts_source_idx, zentra_contacts_email_idx, zentra_contacts_phone_idx, zentra_sync_status_idx;
CREATE INDEX zentra_contacts_stage_idx   ON zentra_contacts (tenant_id, stage);
CREATE INDEX zentra_contacts_follow_idx  ON zentra_contacts (tenant_id, next_follow_up);
CREATE INDEX zentra_contacts_created_idx ON zentra_contacts (tenant_id, created_at);
CREATE INDEX zentra_contacts_source_idx  ON zentra_contacts (tenant_id, source);
CREATE INDEX zentra_contacts_email_idx   ON zentra_contacts (tenant_id, lower(email));
CREATE INDEX zentra_contacts_phone_idx   ON zentra_contacts (tenant_id, phone);
CREATE INDEX zentra_contacts_owner_idx   ON zentra_contacts (tenant_id, owner_id);
CREATE INDEX zentra_sync_status_idx      ON zentra_sync_events (tenant_id, status);
CREATE INDEX zentra_sync_created_idx     ON zentra_sync_events (tenant_id, created_at);
CREATE INDEX zentra_email_logs_created_idx   ON zentra_email_logs (tenant_id, created_at);
CREATE INDEX zentra_webhook_logs_created_idx ON zentra_webhook_logs (tenant_id, created_at);
CREATE INDEX zentra_team_members_tenant_idx  ON zentra_team_members (tenant_id);
CREATE INDEX zentra_email_templates_tenant_idx ON zentra_email_templates (tenant_id);

-- ------------------------------------------------------------------ row-level security
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['settings','team_members','contacts','notes','activities','email_templates','email_logs','sync_events','webhook_logs'] LOOP
    EXECUTE format('ALTER TABLE zentra_%s ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS zentra_company_isolation ON zentra_%s', t);
    EXECUTE format($f$CREATE POLICY zentra_company_isolation ON zentra_%s
      USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::integer)
      WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::integer)$f$, t);
  END LOOP;
END $$;
