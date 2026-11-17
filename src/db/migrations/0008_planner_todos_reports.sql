-- Planner, to-do list, task turnaround time, OneDrive backups, and the permission keys for the new pages.

-- ------------------------------------------------------------------ tasks: time taken (assigned → completed)
ALTER TABLE zentra_tasks ADD COLUMN assigned_at timestamptz, ADD COLUMN completed_at timestamptz;
UPDATE zentra_tasks t SET assigned_at = t.created_at WHERE EXISTS (SELECT 1 FROM zentra_task_assignees a WHERE a.task_id = t.id);
UPDATE zentra_tasks SET completed_at = closed_at WHERE status IN ('done', 'closed');

-- ------------------------------------------------------------------ to-do list
CREATE TABLE zentra_todos (
  id text PRIMARY KEY, tenant_id integer,
  title text NOT NULL,
  member_id text NOT NULL,              -- pending with / assigned to
  created_by text,
  due_date date, remarks text,
  critical boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'done')),
  done_at timestamptz,
  remind_at timestamptz, reminded_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, id),
  FOREIGN KEY (tenant_id, member_id) REFERENCES zentra_team_members (tenant_id, id) ON DELETE CASCADE
);
SELECT zentra_protect('zentra_todos');
CREATE INDEX zentra_todos_member_idx ON zentra_todos (tenant_id, member_id, status);

-- ------------------------------------------------------------------ planner
ALTER TABLE zentra_projects
  ADD COLUMN status text NOT NULL DEFAULT 'live' CHECK (status IN ('live', 'paused', 'done')),
  ADD COLUMN owner_id text, ADD COLUMN client_name text,
  ADD COLUMN priority text NOT NULL DEFAULT 'normal' CHECK (priority IN ('critical', 'high', 'normal', 'low'));

CREATE TABLE zentra_project_members (
  tenant_id integer, project_id text NOT NULL, member_id text NOT NULL,
  PRIMARY KEY (tenant_id, project_id, member_id),
  FOREIGN KEY (tenant_id, project_id) REFERENCES zentra_projects (tenant_id, id) ON DELETE CASCADE,
  FOREIGN KEY (tenant_id, member_id) REFERENCES zentra_team_members (tenant_id, id) ON DELETE CASCADE
);
SELECT zentra_protect('zentra_project_members');

CREATE TABLE zentra_plan_items (
  id text PRIMARY KEY, tenant_id integer,
  project_id text NOT NULL, day date NOT NULL,
  kind text NOT NULL DEFAULT 'post' CHECK (kind IN ('post', 'reel', 'story', 'meeting', 'task', 'note')),
  title text NOT NULL, notes text, at_time text,
  done boolean NOT NULL DEFAULT false,
  remind_at timestamptz, reminded_at timestamptz,
  created_by text, sort double precision NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, id),
  FOREIGN KEY (tenant_id, project_id) REFERENCES zentra_projects (tenant_id, id) ON DELETE CASCADE
);
SELECT zentra_protect('zentra_plan_items');
CREATE INDEX zentra_plan_items_day_idx ON zentra_plan_items (tenant_id, project_id, day);

-- One row per project day: manager / client approval, a day note and a day reminder.
CREATE TABLE zentra_plan_days (
  tenant_id integer, project_id text NOT NULL, day date NOT NULL,
  manager_by text, manager_at timestamptz,
  client_by text, client_at timestamptz,
  note text, remind_at timestamptz, reminded_at timestamptz,
  PRIMARY KEY (tenant_id, project_id, day),
  FOREIGN KEY (tenant_id, project_id) REFERENCES zentra_projects (tenant_id, id) ON DELETE CASCADE
);
SELECT zentra_protect('zentra_plan_days');

-- Links that let a client see one project's planner (and approve it) without signing in.
CREATE TABLE zentra_plan_shares (
  id text PRIMARY KEY, tenant_id integer,
  project_id text NOT NULL,
  token_hash text NOT NULL,
  name text NOT NULL, email text,
  can_approve boolean NOT NULL DEFAULT true,
  created_by text, created_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz, last_viewed_at timestamptz,
  UNIQUE (tenant_id, id),
  FOREIGN KEY (tenant_id, project_id) REFERENCES zentra_projects (tenant_id, id) ON DELETE CASCADE
);
SELECT zentra_protect('zentra_plan_shares');
CREATE UNIQUE INDEX zentra_plan_shares_token_uq ON zentra_plan_shares (token_hash);

-- ------------------------------------------------------------------ OneDrive backups (per company)
ALTER TABLE zentra_settings
  ADD COLUMN onedrive_token_enc text, ADD COLUMN onedrive_account text,
  ADD COLUMN backup_frequency text NOT NULL DEFAULT 'off' CHECK (backup_frequency IN ('off', 'daily', 'weekly', 'monthly')),
  ADD COLUMN backup_keep integer NOT NULL DEFAULT 12 CHECK (backup_keep BETWEEN 1 AND 120),
  ADD COLUMN backup_folder text NOT NULL DEFAULT 'Zentra backups',
  ADD COLUMN backup_last_at timestamptz, ADD COLUMN backup_last_status text;

-- ------------------------------------------------------------------ permissions for the new pages
-- Everyone who works on tasks gets the team dashboard, their to-do list, the planner and their own reports.
UPDATE zentra_roles r SET permissions = r.permissions || jsonb_build_object(
  'team',    greatest(coalesce((r.permissions->>'team')::int, 0), CASE WHEN coalesce((r.permissions->>'tasks')::int, 0) > 0 THEN 1 ELSE 0 END),
  'todo',    CASE WHEN coalesce((r.permissions->>'tasks')::int, 0) >= 2 THEN 2 WHEN coalesce((r.permissions->>'tasks')::int, 0) = 1 THEN 1 ELSE 0 END,
  'planner', coalesce((r.permissions->>'tasks')::int, 0),
  'reports', CASE WHEN coalesce((r.permissions->>'team')::int, 0) >= 2 THEN 2 WHEN coalesce((r.permissions->>'tasks')::int, 0) > 0 THEN 1 ELSE 0 END,
  'cfg_backups',   coalesce((r.permissions->>'cfg_company')::int, 0)
);
