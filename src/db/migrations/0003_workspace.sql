-- Zentra workspace modules: config & permissions, master data, tasks & time, attendance,
-- calendar, notifications, messages, calls, revenue, forecasts, campaigns spend, API keys,
-- documents and email inboxes. Every table carries tenant_id with row-level security, exactly
-- like 0002; links between company records use composite (tenant_id, id) keys.

-- Helper used below and by later migrations: tenant column + default + FK + RLS policy.
CREATE OR REPLACE FUNCTION zentra_protect(tbl text) RETURNS void LANGUAGE plpgsql AS $fn$
BEGIN
  EXECUTE format($f$ALTER TABLE %I ALTER COLUMN tenant_id SET DEFAULT nullif(current_setting('app.tenant_id', true), '')::integer$f$, tbl);
  EXECUTE format('ALTER TABLE %I ALTER COLUMN tenant_id SET NOT NULL', tbl);
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = tbl || '_tenant_fk') THEN
    EXECUTE format('ALTER TABLE %I ADD CONSTRAINT %I FOREIGN KEY (tenant_id) REFERENCES zentra_tenants(id) ON DELETE CASCADE', tbl, tbl || '_tenant_fk');
  END IF;
  EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', tbl);
  EXECUTE format('DROP POLICY IF EXISTS zentra_company_isolation ON %I', tbl);
  EXECUTE format($f$CREATE POLICY zentra_company_isolation ON %I
    USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::integer)
    WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::integer)$f$, tbl);
END $fn$;

-- ------------------------------------------------------------------ master data
CREATE TABLE zentra_master_items (
  id text PRIMARY KEY, tenant_id integer,
  kind text NOT NULL CHECK (kind IN ('designation','department','shift','lead_source','task_type','course')),
  name text NOT NULL,
  data jsonb NOT NULL DEFAULT '{}',          -- shift: { start: "09:00", end: "18:00", days: [1..5], grace: 10 }
  sort integer NOT NULL DEFAULT 0,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, id)
);
CREATE UNIQUE INDEX zentra_master_items_name_uq ON zentra_master_items (tenant_id, kind, lower(name));
SELECT zentra_protect('zentra_master_items');

-- ------------------------------------------------------------------ roles & permissions
CREATE TABLE zentra_roles (
  id text PRIMARY KEY, tenant_id integer,
  name text NOT NULL,
  permissions jsonb NOT NULL DEFAULT '{}',   -- { module: 0 none | 1 own/view | 2 all/manage }
  is_system boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, id)
);
CREATE UNIQUE INDEX zentra_roles_name_uq ON zentra_roles (tenant_id, lower(name));
SELECT zentra_protect('zentra_roles');

-- Employees: extra profile fields on team members.
ALTER TABLE zentra_team_members
  ADD COLUMN phone text,
  ADD COLUMN employee_code text,
  ADD COLUMN designation_id text,
  ADD COLUMN department_id text,
  ADD COLUMN shift_id text,
  ADD COLUMN manager_id text,
  ADD COLUMN role_id text,
  ADD COLUMN joined_on date;
ALTER TABLE zentra_team_members
  ADD CONSTRAINT zentra_team_designation_fk FOREIGN KEY (tenant_id, designation_id) REFERENCES zentra_master_items (tenant_id, id) ON DELETE SET NULL (designation_id),
  ADD CONSTRAINT zentra_team_department_fk FOREIGN KEY (tenant_id, department_id) REFERENCES zentra_master_items (tenant_id, id) ON DELETE SET NULL (department_id),
  ADD CONSTRAINT zentra_team_shift_fk FOREIGN KEY (tenant_id, shift_id) REFERENCES zentra_master_items (tenant_id, id) ON DELETE SET NULL (shift_id),
  ADD CONSTRAINT zentra_team_manager_fk FOREIGN KEY (tenant_id, manager_id) REFERENCES zentra_team_members (tenant_id, id) ON DELETE SET NULL (manager_id),
  ADD CONSTRAINT zentra_team_role_fk FOREIGN KEY (tenant_id, role_id) REFERENCES zentra_roles (tenant_id, id) ON DELETE SET NULL (role_id);

-- Every existing company gets the three standard roles; admins/members are mapped onto them.
-- Owners keep full access regardless of role.
DO $$
DECLARE t record; admin_id text; mgr_id text; member_id text;
BEGIN
  FOR t IN SELECT id FROM zentra_tenants LOOP
    admin_id := gen_random_uuid()::text; mgr_id := gen_random_uuid()::text; member_id := gen_random_uuid()::text;
    INSERT INTO zentra_roles (id, tenant_id, name, is_system, permissions) VALUES
      (admin_id, t.id, 'Admin', true, '{"leads":2,"tasks":2,"calendar":2,"messages":2,"team":2,"calls":2,"email":2,"documents":2,"campaigns":2,"insights":2,"forecasts":2,"data":2,"settings":2}'),
      (mgr_id, t.id, 'Manager', true, '{"leads":2,"tasks":2,"calendar":2,"messages":2,"team":2,"calls":2,"email":2,"documents":2,"campaigns":2,"insights":2,"forecasts":2,"data":1,"settings":0}'),
      (member_id, t.id, 'Member', true, '{"leads":2,"tasks":1,"calendar":1,"messages":2,"team":0,"calls":1,"email":2,"documents":1,"campaigns":0,"insights":0,"forecasts":0,"data":0,"settings":0}');
    UPDATE zentra_team_members SET role_id = CASE WHEN role = 'admin' THEN admin_id ELSE member_id END WHERE tenant_id = t.id AND role <> 'owner';
  END LOOP;
END $$;
UPDATE zentra_team_members SET role = 'member' WHERE role = 'admin';

-- ------------------------------------------------------------------ tasks & time
CREATE TABLE zentra_projects (
  id text PRIMARY KEY, tenant_id integer,
  name text NOT NULL, color text NOT NULL DEFAULT '#5B47E0', description text,
  archived boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, id)
);
SELECT zentra_protect('zentra_projects');

CREATE TABLE zentra_tasks (
  id text PRIMARY KEY, tenant_id integer,
  title text NOT NULL, description text,
  project_id text, type_id text, contact_id text, created_by text,
  status text NOT NULL DEFAULT 'todo' CHECK (status IN ('todo','in_progress','review','done','closed')),
  priority text NOT NULL DEFAULT 'normal' CHECK (priority IN ('urgent','high','normal','low')),
  start_date date, due_date date, closed_at timestamptz,
  sort double precision NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, id),
  FOREIGN KEY (tenant_id, project_id) REFERENCES zentra_projects (tenant_id, id) ON DELETE SET NULL (project_id),
  FOREIGN KEY (tenant_id, type_id) REFERENCES zentra_master_items (tenant_id, id) ON DELETE SET NULL (type_id),
  FOREIGN KEY (tenant_id, contact_id) REFERENCES zentra_contacts (tenant_id, id) ON DELETE SET NULL (contact_id),
  FOREIGN KEY (tenant_id, created_by) REFERENCES zentra_team_members (tenant_id, id) ON DELETE SET NULL (created_by)
);
CREATE INDEX zentra_tasks_status_idx ON zentra_tasks (tenant_id, status, due_date);
SELECT zentra_protect('zentra_tasks');

CREATE TABLE zentra_task_assignees (
  tenant_id integer, task_id text NOT NULL, member_id text NOT NULL,
  PRIMARY KEY (tenant_id, task_id, member_id),
  FOREIGN KEY (tenant_id, task_id) REFERENCES zentra_tasks (tenant_id, id) ON DELETE CASCADE,
  FOREIGN KEY (tenant_id, member_id) REFERENCES zentra_team_members (tenant_id, id) ON DELETE CASCADE
);
CREATE INDEX zentra_task_assignees_member_idx ON zentra_task_assignees (tenant_id, member_id);
SELECT zentra_protect('zentra_task_assignees');

CREATE TABLE zentra_time_entries (
  id text PRIMARY KEY, tenant_id integer,
  task_id text NOT NULL, member_id text NOT NULL,
  started_at timestamptz NOT NULL DEFAULT now(), ended_at timestamptz,
  FOREIGN KEY (tenant_id, task_id) REFERENCES zentra_tasks (tenant_id, id) ON DELETE CASCADE,
  FOREIGN KEY (tenant_id, member_id) REFERENCES zentra_team_members (tenant_id, id) ON DELETE CASCADE
);
CREATE UNIQUE INDEX zentra_time_running_uq ON zentra_time_entries (tenant_id, member_id) WHERE ended_at IS NULL;
CREATE INDEX zentra_time_task_idx ON zentra_time_entries (tenant_id, task_id);
SELECT zentra_protect('zentra_time_entries');

CREATE TABLE zentra_task_comments (
  id text PRIMARY KEY, tenant_id integer,
  task_id text NOT NULL, member_id text, author text NOT NULL, body text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id, task_id) REFERENCES zentra_tasks (tenant_id, id) ON DELETE CASCADE,
  FOREIGN KEY (tenant_id, member_id) REFERENCES zentra_team_members (tenant_id, id) ON DELETE SET NULL (member_id)
);
CREATE INDEX zentra_task_comments_idx ON zentra_task_comments (tenant_id, task_id, created_at);
SELECT zentra_protect('zentra_task_comments');

-- ------------------------------------------------------------------ attendance (from activity in the app)
CREATE TABLE zentra_attendance (
  tenant_id integer, member_id text NOT NULL, day date NOT NULL,
  signed_in_at timestamptz NOT NULL, signed_out_at timestamptz, last_seen_at timestamptz NOT NULL,
  last_state text NOT NULL DEFAULT 'active' CHECK (last_state IN ('active','idle')),
  worked_sec integer NOT NULL DEFAULT 0, away_sec integer NOT NULL DEFAULT 0,
  PRIMARY KEY (tenant_id, member_id, day),
  FOREIGN KEY (tenant_id, member_id) REFERENCES zentra_team_members (tenant_id, id) ON DELETE CASCADE
);
SELECT zentra_protect('zentra_attendance');

-- ------------------------------------------------------------------ calendar & notifications
CREATE TABLE zentra_events (
  id text PRIMARY KEY, tenant_id integer,
  title text NOT NULL, type text NOT NULL DEFAULT 'meeting' CHECK (type IN ('meeting','call','follow_up','reminder','other')),
  starts_at timestamptz NOT NULL, ends_at timestamptz NOT NULL, all_day boolean NOT NULL DEFAULT false,
  location text, description text, contact_id text, created_by text,
  reminder_min integer DEFAULT 15, reminded_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, id),
  FOREIGN KEY (tenant_id, contact_id) REFERENCES zentra_contacts (tenant_id, id) ON DELETE SET NULL (contact_id),
  FOREIGN KEY (tenant_id, created_by) REFERENCES zentra_team_members (tenant_id, id) ON DELETE SET NULL (created_by)
);
CREATE INDEX zentra_events_time_idx ON zentra_events (tenant_id, starts_at);
SELECT zentra_protect('zentra_events');

CREATE TABLE zentra_event_attendees (
  tenant_id integer, event_id text NOT NULL, member_id text NOT NULL,
  PRIMARY KEY (tenant_id, event_id, member_id),
  FOREIGN KEY (tenant_id, event_id) REFERENCES zentra_events (tenant_id, id) ON DELETE CASCADE,
  FOREIGN KEY (tenant_id, member_id) REFERENCES zentra_team_members (tenant_id, id) ON DELETE CASCADE
);
SELECT zentra_protect('zentra_event_attendees');

CREATE TABLE zentra_notifications (
  id text PRIMARY KEY, tenant_id integer, member_id text NOT NULL,
  kind text NOT NULL, title text NOT NULL, body text, link text,
  dedupe_key text, read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id, member_id) REFERENCES zentra_team_members (tenant_id, id) ON DELETE CASCADE
);
CREATE INDEX zentra_notifications_member_idx ON zentra_notifications (tenant_id, member_id, created_at DESC);
CREATE UNIQUE INDEX zentra_notifications_dedupe_uq ON zentra_notifications (tenant_id, member_id, dedupe_key) WHERE dedupe_key IS NOT NULL;
SELECT zentra_protect('zentra_notifications');

-- ------------------------------------------------------------------ messages
CREATE TABLE zentra_channels (
  id text PRIMARY KEY, tenant_id integer,
  kind text NOT NULL CHECK (kind IN ('direct','group')), name text,
  direct_key text,                         -- sorted member ids, so a pair has one conversation
  created_by text, last_message_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, id),
  FOREIGN KEY (tenant_id, created_by) REFERENCES zentra_team_members (tenant_id, id) ON DELETE SET NULL (created_by)
);
CREATE UNIQUE INDEX zentra_channels_direct_uq ON zentra_channels (tenant_id, direct_key) WHERE direct_key IS NOT NULL;
SELECT zentra_protect('zentra_channels');

CREATE TABLE zentra_channel_members (
  tenant_id integer, channel_id text NOT NULL, member_id text NOT NULL,
  last_read_at timestamptz NOT NULL DEFAULT now(), is_admin boolean NOT NULL DEFAULT false,
  PRIMARY KEY (tenant_id, channel_id, member_id),
  FOREIGN KEY (tenant_id, channel_id) REFERENCES zentra_channels (tenant_id, id) ON DELETE CASCADE,
  FOREIGN KEY (tenant_id, member_id) REFERENCES zentra_team_members (tenant_id, id) ON DELETE CASCADE
);
CREATE INDEX zentra_channel_members_member_idx ON zentra_channel_members (tenant_id, member_id);
SELECT zentra_protect('zentra_channel_members');

CREATE TABLE zentra_messages (
  id text PRIMARY KEY, tenant_id integer,
  channel_id text NOT NULL, member_id text, body text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id, channel_id) REFERENCES zentra_channels (tenant_id, id) ON DELETE CASCADE,
  FOREIGN KEY (tenant_id, member_id) REFERENCES zentra_team_members (tenant_id, id) ON DELETE SET NULL (member_id)
);
CREATE INDEX zentra_messages_channel_idx ON zentra_messages (tenant_id, channel_id, created_at);
SELECT zentra_protect('zentra_messages');

-- ------------------------------------------------------------------ calls, revenue, forecasts, campaigns
CREATE TABLE zentra_calls (
  id text PRIMARY KEY, tenant_id integer,
  contact_id text, member_id text,
  direction text NOT NULL DEFAULT 'outbound' CHECK (direction IN ('outbound','inbound')),
  from_number text, to_number text,
  started_at timestamptz NOT NULL DEFAULT now(), duration_sec integer NOT NULL DEFAULT 0,
  outcome text, recording_url text, summary text,
  provider text NOT NULL DEFAULT 'manual', external_id text,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id, contact_id) REFERENCES zentra_contacts (tenant_id, id) ON DELETE SET NULL (contact_id),
  FOREIGN KEY (tenant_id, member_id) REFERENCES zentra_team_members (tenant_id, id) ON DELETE SET NULL (member_id)
);
CREATE UNIQUE INDEX zentra_calls_external_uq ON zentra_calls (tenant_id, provider, external_id) WHERE external_id IS NOT NULL;
CREATE INDEX zentra_calls_time_idx ON zentra_calls (tenant_id, started_at);
CREATE INDEX zentra_calls_contact_idx ON zentra_calls (tenant_id, contact_id);
SELECT zentra_protect('zentra_calls');

CREATE TABLE zentra_revenue (
  id text PRIMARY KEY, tenant_id integer,
  contact_id text, member_id text,
  amount numeric(14,2) NOT NULL, currency text,
  received_on date NOT NULL DEFAULT current_date,
  source text NOT NULL DEFAULT 'manual', reference text, note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id, contact_id) REFERENCES zentra_contacts (tenant_id, id) ON DELETE SET NULL (contact_id),
  FOREIGN KEY (tenant_id, member_id) REFERENCES zentra_team_members (tenant_id, id) ON DELETE SET NULL (member_id)
);
CREATE UNIQUE INDEX zentra_revenue_ref_uq ON zentra_revenue (tenant_id, source, reference) WHERE reference IS NOT NULL;
CREATE INDEX zentra_revenue_day_idx ON zentra_revenue (tenant_id, received_on);
SELECT zentra_protect('zentra_revenue');

-- Targets/forecasts: one number per month, metric and scope (whole company, a department or a person).
CREATE TABLE zentra_targets (
  id text PRIMARY KEY, tenant_id integer,
  period text NOT NULL CHECK (period ~ '^\d{4}-\d{2}$'),
  metric text NOT NULL CHECK (metric IN ('leads','enrolments','revenue','calls')),
  scope text NOT NULL DEFAULT 'company' CHECK (scope IN ('company','department','member')),
  scope_id text NOT NULL DEFAULT '',
  value numeric(14,2) NOT NULL, note text, set_by text,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX zentra_targets_uq ON zentra_targets (tenant_id, period, metric, scope, scope_id);
SELECT zentra_protect('zentra_targets');

CREATE TABLE zentra_campaign_spend (
  id text PRIMARY KEY, tenant_id integer,
  campaign text NOT NULL, period text NOT NULL CHECK (period ~ '^\d{4}-\d{2}$'),
  amount numeric(14,2) NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX zentra_campaign_spend_uq ON zentra_campaign_spend (tenant_id, lower(campaign), period);
SELECT zentra_protect('zentra_campaign_spend');

-- ------------------------------------------------------------------ integrations
CREATE TABLE zentra_api_keys (
  id text PRIMARY KEY, tenant_id integer,
  name text NOT NULL, prefix text NOT NULL, key_hash text NOT NULL UNIQUE,
  created_by text, last_used_at timestamptz, revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
SELECT zentra_protect('zentra_api_keys');

-- ------------------------------------------------------------------ documents
CREATE TABLE zentra_documents (
  id text PRIMARY KEY, tenant_id integer,
  name text NOT NULL, mime text, size bigint NOT NULL DEFAULT 0,
  storage text NOT NULL DEFAULT 'local' CHECK (storage IN ('local','drive')),
  path text, drive_file_id text, web_link text, folder text,
  contact_id text, uploaded_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id, contact_id) REFERENCES zentra_contacts (tenant_id, id) ON DELETE SET NULL (contact_id),
  FOREIGN KEY (tenant_id, uploaded_by) REFERENCES zentra_team_members (tenant_id, id) ON DELETE SET NULL (uploaded_by)
);
CREATE INDEX zentra_documents_idx ON zentra_documents (tenant_id, created_at DESC);
SELECT zentra_protect('zentra_documents');

ALTER TABLE zentra_settings
  ADD COLUMN drive_refresh_token text,
  ADD COLUMN drive_account text,
  ADD COLUMN drive_folder_id text;

-- ------------------------------------------------------------------ email inboxes
CREATE TABLE zentra_mail_accounts (
  id text PRIMARY KEY, tenant_id integer, member_id text NOT NULL,
  email text NOT NULL, display_name text,
  imap_host text NOT NULL, imap_port integer NOT NULL DEFAULT 993, imap_secure boolean NOT NULL DEFAULT true,
  smtp_host text NOT NULL, smtp_port integer NOT NULL DEFAULT 465, smtp_secure boolean NOT NULL DEFAULT true,
  username text NOT NULL, password_enc text NOT NULL,
  sync_state jsonb NOT NULL DEFAULT '{}',     -- { INBOX: { uidValidity, lastUid }, Sent: {...} }
  last_sync_at timestamptz, last_error text, active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, id),
  FOREIGN KEY (tenant_id, member_id) REFERENCES zentra_team_members (tenant_id, id) ON DELETE CASCADE
);
CREATE UNIQUE INDEX zentra_mail_accounts_member_uq ON zentra_mail_accounts (tenant_id, member_id);
SELECT zentra_protect('zentra_mail_accounts');

CREATE TABLE zentra_mail_messages (
  id text PRIMARY KEY, tenant_id integer,
  account_id text NOT NULL, member_id text NOT NULL,
  folder text NOT NULL, uid bigint NOT NULL,
  message_id text, in_reply_to text, thread_key text,
  from_addr text, from_name text, to_addrs jsonb NOT NULL DEFAULT '[]', cc_addrs jsonb NOT NULL DEFAULT '[]',
  subject text, sent_at timestamptz, snippet text, text_body text, html_body text,
  has_attachments boolean NOT NULL DEFAULT false, seen boolean NOT NULL DEFAULT false,
  contact_id text,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id, account_id) REFERENCES zentra_mail_accounts (tenant_id, id) ON DELETE CASCADE,
  FOREIGN KEY (tenant_id, member_id) REFERENCES zentra_team_members (tenant_id, id) ON DELETE CASCADE,
  FOREIGN KEY (tenant_id, contact_id) REFERENCES zentra_contacts (tenant_id, id) ON DELETE SET NULL (contact_id)
);
CREATE UNIQUE INDEX zentra_mail_uid_uq ON zentra_mail_messages (tenant_id, account_id, folder, uid);
CREATE INDEX zentra_mail_list_idx ON zentra_mail_messages (tenant_id, member_id, folder, sent_at DESC);
CREATE INDEX zentra_mail_contact_idx ON zentra_mail_messages (tenant_id, contact_id);
SELECT zentra_protect('zentra_mail_messages');

-- Contacts: amount field reserved for the revenue integration; quick lookup by owner already exists.
ALTER TABLE zentra_contacts ADD COLUMN amount numeric(14,2);
