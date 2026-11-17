// Config pages and the permission each needs. Shared by the server page (what to load) and the browser (what to show).
export const TAB_ACCESS: { key: string; perm: string; min: number }[] = [
  { key: "workspace", perm: "cfg_company", min: 2 },
  { key: "team", perm: "cfg_employees", min: 2 },
  { key: "roles", perm: "cfg_roles", min: 2 },
  { key: "master", perm: "cfg_master", min: 2 },
  { key: "emails", perm: "cfg_emails", min: 2 },
  { key: "integrations", perm: "cfg_integrations", min: 2 },
  { key: "api", perm: "cfg_api", min: 2 },
  { key: "data", perm: "data", min: 1 },
  { key: "import", perm: "cfg_leadimport", min: 2 },
  { key: "log", perm: "cfg_log", min: 2 },
  { key: "backups", perm: "cfg_backups", min: 2 },
  { key: "companies", perm: "__owner", min: 1 },
];
export const canOpenTab = (perms: Record<string, number>, key: string) => {
  const t = TAB_ACCESS.find((x) => x.key === key);
  return !!t && (perms[t.perm] ?? 0) >= t.min;
};
