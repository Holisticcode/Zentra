// Roles & permissions, down to page level. Each key has a level: 0 = no access, 1 = own / view, 2 = all / manage.
// Shared by server and browser.

export type Perms = Record<string, number>;
export type Module = { key: string; label: string; levels: string[]; group: string; help?: string; needs?: string };

export const MODULES: Module[] = [
  { group: "Overview", key: "dashboard", label: "Dashboard", levels: ["Hidden", "Show", "Show"] },
  { group: "Overview", key: "insights", label: "Insights", levels: ["Hidden", "Show", "Show"] },
  { group: "Overview", key: "forecasts", label: "Forecasts", levels: ["Hidden", "View", "View & set (HOD)"] },
  { group: "Sales", key: "leads", label: "Leads", levels: ["No access", "Their own leads", "All leads"], help: "Also decides whose leads they see on every other page" },
  { group: "Sales", key: "pipeline", label: "Pipeline", levels: ["Hidden", "Show", "Show"], needs: "leads" },
  { group: "Sales", key: "followups", label: "Follow-ups", levels: ["Hidden", "Show", "Show"], needs: "leads" },
  { group: "Sales", key: "campaigns", label: "Campaigns", levels: ["Hidden", "View", "View & enter spend"] },
  { group: "Sales", key: "calls", label: "Calls", levels: ["Hidden", "Their own calls", "All calls"] },
  { group: "Sales", key: "email", label: "Email", levels: ["Hidden", "Their own mailbox", "Their own mailbox"] },
  { group: "Sales", key: "documents", label: "Documents", levels: ["Hidden", "View & download", "Upload & delete"] },
  { group: "Work", key: "tasks", label: "Tasks", levels: ["Hidden", "Their own tasks", "Everyone's tasks"], help: "Anyone with Tasks can create tasks and assign them to anyone; “own” means they see tasks they're on or created" },
  { group: "Work", key: "task_notes", label: "Task notes",
    levels: ["Add notes, edit their own", "Add notes, edit their own", "Pin, delete & see after completion"],
    help: "Full: pin notes, edit pinned notes, delete notes, and see notes on tasks completed more than 24 hours ago. Owners always can" },
  { group: "Work", key: "projects", label: "Projects", levels: ["Hidden", "View & create their own", "Manage all projects"] },
  { group: "Work", key: "issues", label: "Issues", levels: ["Hidden", "Work on issues", "Work on issues & edit statuses"], help: "Anyone with Issues can raise issues and share a project they own; people a project is shared with see only that project" },
  { group: "Work", key: "calendar", label: "Calendar", levels: ["Hidden", "Their own events", "Everyone's events"] },
  { group: "Work", key: "messages", label: "Messages", levels: ["Hidden", "Chat & groups", "Chat & groups"] },
  { group: "Work", key: "todo", label: "To-do list", levels: ["Hidden", "Their own list", "Everyone's lists"] },
  { group: "Work", key: "planner", label: "Planner", levels: ["Hidden", "Plan", "Plan & approve as manager"] },
  { group: "Work", key: "team", label: "Team dashboard", levels: ["Hidden", "Show (all employees)", "Show (all employees)"] },
  { group: "Work", key: "reports", label: "Reports", levels: ["Hidden", "Their own", "Everyone's"] },
  { group: "Config", key: "cfg_company", label: "Company name, logo, colours", levels: ["Hidden", "Hidden", "Manage"] },
  { group: "Config", key: "cfg_employees", label: "Employees & company access", levels: ["Hidden", "Hidden", "Manage"] },
  { group: "Config", key: "cfg_roles", label: "Roles & permissions", levels: ["Hidden", "Hidden", "Manage"] },
  { group: "Config", key: "cfg_master", label: "Master data", levels: ["Hidden", "Hidden", "Manage"] },
  { group: "Config", key: "cfg_emails", label: "Automatic emails", levels: ["Hidden", "Hidden", "Manage"] },
  { group: "Config", key: "cfg_integrations", label: "Meta, Google & Drive", levels: ["Hidden", "Hidden", "Manage"] },
  { group: "Config", key: "cfg_api", label: "API keys", levels: ["Hidden", "Hidden", "Manage"] },
  { group: "Config", key: "data", label: "Import & export", levels: ["Hidden", "Export", "Import & export"] },
  { group: "Config", key: "cfg_leadimport", label: "Upload leads", levels: ["Hidden", "Hidden", "Manage"], needs: "leads" },
  { group: "Config", key: "cfg_log", label: "Delivery log", levels: ["Hidden", "Hidden", "View"] },
  { group: "Config", key: "cfg_backups", label: "Backups (OneDrive)", levels: ["Hidden", "Hidden", "Manage"] },
];
export const CONFIG_KEYS = MODULES.filter((m) => m.group === "Config").map((m) => m.key);

export const FULL: Perms = Object.fromEntries(MODULES.map((m) => [m.key, 2]));
const none = (keys: string[]) => Object.fromEntries(keys.map((k) => [k, 0]));

export const DEFAULT_ROLES: { name: string; permissions: Perms }[] = [
  { name: "Admin", permissions: FULL },
  { name: "Manager", permissions: { ...FULL, ...none(CONFIG_KEYS), data: 1 } },
  {
    name: "Member",
    permissions: {
      ...none(MODULES.map((m) => m.key)),
      dashboard: 1, leads: 2, pipeline: 1, followups: 1, calls: 1, email: 2, documents: 1, tasks: 1, calendar: 1, messages: 2,
      todo: 1, planner: 1, team: 1, reports: 1, projects: 1, issues: 1,
    },
  },
];

export const level = (p: Perms | undefined, key: string) => Math.max(0, Math.min(2, Number(p?.[key] ?? 0)));
/** Can open Config at all (any Config page). */
export const hasConfig = (p: Perms | undefined) => CONFIG_KEYS.some((k) => level(p, k) >= (k === "data" ? 1 : 2));

/** Keeps a role consistent: a page that shows leads needs Leads access, and levels stay 0–2. */
export function normalizePerms(p: Perms): Perms {
  const out: Perms = Object.fromEntries(MODULES.map((m) => [m.key, level(p, m.key)]));
  for (const m of MODULES) if (m.needs && out[m.key] > 0 && out[m.needs] === 0) out[m.needs] = 1;
  return out;
}

/** First page this person can open (where they land after sign-in or switching company). */
export function homePath(p: Perms, owner: boolean) {
  if (owner) return "/dashboard";
  const pages: [string, string][] = [["dashboard", "/dashboard"], ["leads", "/contacts"], ["pipeline", "/pipeline"], ["followups", "/follow-ups"],
    ["tasks", "/tasks"], ["todo", "/todo"], ["planner", "/planner"], ["issues", "/issues"], ["projects", "/projects"], ["messages", "/messages"], ["calendar", "/calendar"], ["insights", "/insights"], ["forecasts", "/forecasts"],
    ["campaigns", "/campaigns"], ["calls", "/calls"], ["email", "/email"], ["documents", "/documents"], ["team", "/team"]];
  return pages.find(([k]) => level(p, k) >= 1)?.[1] ?? (hasConfig(p) ? "/settings" : "/no-access");
}
