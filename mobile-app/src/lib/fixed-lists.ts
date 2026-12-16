// Fixed lists copied from the website's own code, for pages where the website has no API that returns them.
// If one changes on the website, change it here too.
import type { Config } from '@/ui/admin/common';

export const MODULES: Config['modules'] = [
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
    help: "Full: pin notes, edit pinned notes, delete notes, and see notes on tasks closed more than 24 hours ago. Owners always can" },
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

export const IMPORT_TYPES: Config['importTypes'] = {
  employees: { label: "Employees", fields: [
    { key: "name", label: "Name", required: true }, { key: "email", label: "Email" }, { key: "phone", label: "Phone" }, { key: "employeeCode", label: "Employee code" },
    { key: "designation", label: "Designation" }, { key: "department", label: "Department" }, { key: "shift", label: "Shift" },
    { key: "manager", label: "Reports to", hint: "name or email" }, { key: "role", label: "Role", hint: "Admin, Manager, Member…" }, { key: "joinedOn", label: "Joined on", hint: "YYYY-MM-DD" },
  ] },
  tasks: { label: "Tasks", fields: [
    { key: "title", label: "Task", required: true }, { key: "description", label: "Description" }, { key: "project", label: "Project" },
    { key: "assignees", label: "Assignees", hint: "names or emails, separated by ;" }, { key: "status", label: "Status", hint: "To do, In progress, Review, Done, Closed" },
    { key: "priority", label: "Priority", hint: "Urgent, High, Normal, Low" }, { key: "startDate", label: "Start date" }, { key: "dueDate", label: "Due date" },
  ] },
  master: { label: "Master data", fields: [
    { key: "kind", label: "List", required: true, hint: "department, designation, shift, lead_source, course, task_type, lead_outcome" }, { key: "name", label: "Name", required: true },
  ] },
  revenue: { label: "Revenue", fields: [
    { key: "amount", label: "Amount", required: true }, { key: "receivedOn", label: "Date", hint: "YYYY-MM-DD" }, { key: "reference", label: "Reference / invoice" },
    { key: "email", label: "Lead email" }, { key: "phone", label: "Lead mobile" }, { key: "note", label: "Note" },
  ] },
};

export const BRAND_PRESETS = [
  { name: "Zentra", value: "#5B47E0" },
  { name: "Eucalyptus", value: "#0F766E" },
  { name: "Harbour", value: "#1D4ED8" },
  { name: "Ultraviolet", value: "#6D28D9" },
  { name: "Ember", value: "#C2410C" },
  { name: "Rosella", value: "#BE123C" },
  { name: "Graphite", value: "#334155" },
];

export const TEMPLATE_VARS = [
  "first_name",
  "full_name",
  "email",
  "phone",
  "course",
  "company_name",
  "owner_name",
];

export const OUTCOME_REASONS = [
  "Enrolled",
  "Will enrol next intake",
  "Thinking about it",
  "Too expensive",
  "Timing doesn't suit",
  "Too far / can't attend",
  "No answer",
  "Wrong number / fake",
  "Not interested",
  "Already enrolled elsewhere",
  "Other",
];

export const SOURCES = ["Meta", "Google", "Website", "Referral", "Walk-in", "Import", "Manual"];

export const WHEN_TO_START = ["ASAP", "Within 2 weeks", "Next month", "Next intake", "Just researching"];

export const BEST_TIME = ["Morning", "Midday", "Afternoon", "Evening", "Weekend"];
