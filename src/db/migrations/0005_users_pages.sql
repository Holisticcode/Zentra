-- One sign-in for several companies, page-level permissions, and the company-wide message channel.
--
-- zentra_users is a platform table (the app's restricted login can't read it): one row per person
-- who can sign in, with their password. Each company they belong to has its own team member row
-- (its own role, department, data) linked by user_id. Company data stays separated exactly as before.

CREATE TABLE zentra_users (
  id              text PRIMARY KEY,
  email           text NOT NULL,
  name            text NOT NULL,
  password_hash   text NOT NULL,
  session_version integer NOT NULL DEFAULT 1,
  last_tenant_id  integer REFERENCES zentra_tenants(id) ON DELETE SET NULL,
  last_login_at   timestamptz,
  created_at      timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX zentra_users_email_uq ON zentra_users (lower(email));

ALTER TABLE zentra_team_members ADD COLUMN user_id text REFERENCES zentra_users(id) ON DELETE SET NULL;

-- Existing logins become users (emails were already unique across the platform).
INSERT INTO zentra_users (id, email, name, password_hash, session_version, last_tenant_id, last_login_at, created_at)
SELECT gen_random_uuid()::text, lower(m.email), m.name, m.password_hash, m.session_version, m.tenant_id, m.last_login_at, m.created_at
FROM zentra_team_members m
WHERE m.can_login AND m.password_hash IS NOT NULL AND m.email IS NOT NULL;
UPDATE zentra_team_members m SET user_id = u.id FROM zentra_users u WHERE m.can_login AND lower(m.email) = lower(u.email);
-- Passwords now live only on the sign-in.
UPDATE zentra_team_members SET password_hash = NULL WHERE password_hash IS NOT NULL;

-- A person appears at most once per company; the same login may now belong to several companies.
DROP INDEX IF EXISTS zentra_team_login_email_uq;
CREATE UNIQUE INDEX zentra_team_user_uq ON zentra_team_members (tenant_id, user_id) WHERE user_id IS NOT NULL;
CREATE INDEX zentra_team_members_user_idx ON zentra_team_members (user_id);

-- ------------------------------------------------------------------ page-level permissions
-- New page keys default from what each role could already see, so nobody loses access.
UPDATE zentra_roles r SET permissions = (r.permissions || jsonb_build_object(
  'dashboard',  CASE WHEN coalesce((r.permissions->>'leads')::int, 0) > 0 THEN 1 ELSE 0 END,
  'pipeline',   CASE WHEN coalesce((r.permissions->>'leads')::int, 0) > 0 THEN 1 ELSE 0 END,
  'followups',  CASE WHEN coalesce((r.permissions->>'leads')::int, 0) > 0 THEN 1 ELSE 0 END,
  'cfg_company',      CASE WHEN coalesce((r.permissions->>'settings')::int, 0) >= 2 THEN 2 ELSE 0 END,
  'cfg_employees',    CASE WHEN coalesce((r.permissions->>'settings')::int, 0) >= 2 THEN 2 ELSE 0 END,
  'cfg_roles',        CASE WHEN coalesce((r.permissions->>'settings')::int, 0) >= 2 THEN 2 ELSE 0 END,
  'cfg_master',       CASE WHEN coalesce((r.permissions->>'settings')::int, 0) >= 2 THEN 2 ELSE 0 END,
  'cfg_emails',       CASE WHEN coalesce((r.permissions->>'settings')::int, 0) >= 2 THEN 2 ELSE 0 END,
  'cfg_integrations', CASE WHEN coalesce((r.permissions->>'settings')::int, 0) >= 2 THEN 2 ELSE 0 END,
  'cfg_api',          CASE WHEN coalesce((r.permissions->>'settings')::int, 0) >= 2 THEN 2 ELSE 0 END,
  'cfg_leadimport',   CASE WHEN coalesce((r.permissions->>'settings')::int, 0) >= 2 THEN 2 ELSE 0 END,
  'cfg_log',          CASE WHEN coalesce((r.permissions->>'settings')::int, 0) >= 2 THEN 2 ELSE 0 END
)) - 'settings';

-- ------------------------------------------------------------------ messages
ALTER TABLE zentra_channels DROP CONSTRAINT IF EXISTS zentra_channels_kind_check;
ALTER TABLE zentra_channels ADD CONSTRAINT zentra_channels_kind_check CHECK (kind IN ('direct', 'group', 'general'));
CREATE UNIQUE INDEX zentra_channels_general_uq ON zentra_channels (tenant_id) WHERE kind = 'general';
ALTER TABLE zentra_messages ADD COLUMN attachment jsonb;   -- { id, name, size, mime } of a file in zentra_documents
ALTER TABLE zentra_messages ADD COLUMN mentions text[] NOT NULL DEFAULT '{}';
CREATE INDEX zentra_documents_folder_idx ON zentra_documents (tenant_id, folder);
