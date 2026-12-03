-- Projects page, Issues page with sharing, task-note permissions, company name sync.

-- ------------------------------------------------------------------ task notes
ALTER TABLE zentra_task_comments ADD COLUMN IF NOT EXISTS edited_at timestamptz;

-- ------------------------------------------------------------------ the company's name in one place
-- Config used to change only the settings copy; the company list and sign-in picker read the licence's name.
UPDATE zentra_tenants t SET name = s.company_name
  FROM zentra_settings s
 WHERE s.tenant_id = t.id AND s.company_name IS NOT NULL AND btrim(s.company_name) <> '' AND s.company_name <> t.name;

-- ------------------------------------------------------------------ projects
ALTER TABLE zentra_projects
  ADD COLUMN IF NOT EXISTS code text,
  ADD COLUMN IF NOT EXISTS start_date date,
  ADD COLUMN IF NOT EXISTS end_date date;
-- Number existing projects PRJ-001, PRJ-002… per company, oldest first.
WITH n AS (SELECT id, tenant_id, row_number() OVER (PARTITION BY tenant_id ORDER BY created_at, id) AS k FROM zentra_projects WHERE code IS NULL)
UPDATE zentra_projects p SET code = 'PRJ-' || lpad(n.k::text, 3, '0') FROM n WHERE n.id = p.id;

-- ------------------------------------------------------------------ issue statuses (per company, editable)
CREATE TABLE zentra_issue_statuses (
  id text PRIMARY KEY, tenant_id integer,
  name text NOT NULL,
  color text NOT NULL DEFAULT '#64748B',
  done boolean NOT NULL DEFAULT false,         -- counts as completed (resolved for good)
  owner_only boolean NOT NULL DEFAULT false,   -- only the project's owner (or whoever raised the issue) can set it
  sort integer NOT NULL DEFAULT 0,
  UNIQUE (tenant_id, id)
);
SELECT zentra_protect('zentra_issue_statuses');

-- ------------------------------------------------------------------ issues
CREATE TABLE zentra_issues (
  id text PRIMARY KEY, tenant_id integer,
  project_id text NOT NULL,
  n integer NOT NULL,                          -- number within the project
  title text NOT NULL,
  owner_remarks text, team_remarks text,
  due_date date,
  status_id text,
  assignee text,                               -- m:<member id> or s:<share id>
  raised_by text,                              -- m:<member id> or s:<share id>
  raised_by_name text NOT NULL,
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, id),
  UNIQUE (tenant_id, project_id, n),
  FOREIGN KEY (tenant_id, project_id) REFERENCES zentra_projects (tenant_id, id) ON DELETE CASCADE
);
SELECT zentra_protect('zentra_issues');
CREATE INDEX zentra_issues_project_idx ON zentra_issues (tenant_id, project_id);

-- What happened on an issue: remarks, status changes, comments from either side.
CREATE TABLE zentra_issue_events (
  id text PRIMARY KEY, tenant_id integer,
  issue_id text NOT NULL,
  by_name text NOT NULL, by_ref text,          -- m:<member id> or s:<share id>
  kind text NOT NULL DEFAULT 'comment',        -- comment | change
  body text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, id),
  FOREIGN KEY (tenant_id, issue_id) REFERENCES zentra_issues (tenant_id, id) ON DELETE CASCADE
);
SELECT zentra_protect('zentra_issue_events');
CREATE INDEX zentra_issue_events_issue_idx ON zentra_issue_events (tenant_id, issue_id, created_at);

-- ------------------------------------------------------------------ sharing a project's issues
-- A project's issues shared with one person: a Zentra sign-in (any company) or a Taskboard user.
-- They accept first; then they see the project on their own Issues page.
CREATE TABLE zentra_issue_shares (
  id text PRIMARY KEY, tenant_id integer,
  project_id text NOT NULL,
  email text NOT NULL,
  app text NOT NULL DEFAULT 'zentra' CHECK (app IN ('zentra', 'taskboard')),
  user_id text,                                -- zentra_users.id when app = 'zentra'
  name text,                                   -- their name once known
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'declined', 'revoked')),
  invited_by text, invited_by_name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  responded_at timestamptz, last_seen_at timestamptz,
  UNIQUE (tenant_id, id),
  FOREIGN KEY (tenant_id, project_id) REFERENCES zentra_projects (tenant_id, id) ON DELETE CASCADE
);
SELECT zentra_protect('zentra_issue_shares');
CREATE INDEX zentra_issue_shares_user_idx ON zentra_issue_shares (user_id) WHERE status IN ('pending', 'accepted');
CREATE UNIQUE INDEX zentra_issue_shares_live_uq ON zentra_issue_shares (tenant_id, project_id, app, lower(email)) WHERE status IN ('pending', 'accepted');

-- ------------------------------------------------------------------ permissions
-- Projects and Issues for everyone who has Tasks (managers manage all); Task notes stays with Admin roles.
UPDATE zentra_roles r SET permissions = r.permissions || jsonb_build_object(
  'projects', coalesce((r.permissions->>'tasks')::int, 0),
  'issues', coalesce((r.permissions->>'tasks')::int, 0),
  'task_notes', CASE WHEN r.name = 'Admin' THEN 2 ELSE coalesce((r.permissions->>'task_notes')::int, 0) END
);
