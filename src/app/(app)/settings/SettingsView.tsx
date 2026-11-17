"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { Building, Building2, CloudUpload, Code2, Database, FileUp, ListTree, Mail, Plug, ScrollText, ShieldCheck, Users } from "lucide-react";
import { cx } from "@/components/ui";
import type { PublicSettings } from "@/lib/settings";
import type { MasterItem, Role, TeamMember } from "@/db/schema";
import { WorkspaceTab } from "./WorkspaceTab";
import { canOpenTab } from "./tabs";
import { EmployeesTab } from "./EmployeesTab";
import { RolesTab } from "./RolesTab";
import { MasterTab } from "./MasterTab";
import { ApiTab } from "./ApiTab";
import { DataTab } from "./DataTab";
import { EmailTab, type Template } from "./EmailTab";
import { IntegrationsTab } from "./IntegrationsTab";
import { ImportTab } from "./ImportTab";
import { LogTab, type Logs } from "./LogTab";
import { BackupsTab } from "./BackupsTab";
import { CompaniesTab } from "./CompaniesTab";

const TABS = [
  { key: "workspace", label: "Company", icon: Building2, sub: "Name, logo and colours" },
  { key: "team", label: "Employees", icon: Users, sub: "People, logins and lead owners" },
  { key: "roles", label: "Roles & permissions", icon: ShieldCheck, sub: "Who can see what" },
  { key: "master", label: "Master data", icon: ListTree, sub: "Departments, shifts, sources…" },
  { key: "emails", label: "Automatic emails", icon: Mail, sub: "Stage emails and sending" },
  { key: "integrations", label: "Meta & Google", icon: Plug, sub: "Lead capture and results sync" },
  { key: "api", label: "API & integrations", icon: Code2, sub: "Calls, revenue, website leads" },
  { key: "data", label: "Import & export", icon: Database, sub: "Upload and download data" },
  { key: "import", label: "Upload leads", icon: FileUp, sub: "CSV, Excel or Bigin export" },
  { key: "backups", label: "Backups", icon: CloudUpload, sub: "OneDrive, monthly or daily" },
  { key: "companies", label: "Companies", icon: Building, sub: "Create and open companies" },
  { key: "log", label: "Delivery log", icon: ScrollText, sub: "What came in and went out" },
];

export function SettingsView(props: {
  tab: string; settings: PublicSettings; team: TeamMember[]; templates: Template[]; logs: Logs;
  hooks: { meta: string; google: string }; seats: { used: number; max: number }; me: { id: string | null; role: string };
  roles: Role[]; masters: MasterItem[]; perms: Record<string, number>;
}) {
  const router = useRouter();
  const [settings, setSettings] = useState(props.settings);
  const tabs = TABS.filter((t) => canOpenTab(props.perms, t.key));
  const tab = tabs.some((t) => t.key === props.tab) ? props.tab : tabs[0]?.key;
  const refresh = () => router.refresh();

  let body: ReactNode = null;
  if (tab === "workspace") body = <WorkspaceTab settings={settings} onSaved={(s) => { setSettings(s); refresh(); }} />;
  if (tab === "team") body = <EmployeesTab team={props.team} roles={props.roles} masters={props.masters} seats={props.seats} me={props.me} onChange={refresh} />;
  if (tab === "roles") body = <RolesTab roles={props.roles} team={props.team} onChange={refresh} />;
  if (tab === "master") body = <MasterTab items={props.masters} onChange={refresh} />;
  if (tab === "api") body = <ApiTab />;
  if (tab === "data") body = <DataTab canImport={(props.perms.data ?? 0) >= 2} />;
  if (tab === "emails") body = <EmailTab settings={settings} templates={props.templates} onSaved={(s) => { setSettings(s); refresh(); }} onTemplates={refresh} />;
  if (tab === "integrations") body = <IntegrationsTab settings={settings} hooks={props.hooks} onSaved={(s) => { setSettings(s); refresh(); }} />;
  if (tab === "import") body = <ImportTab />;
  if (tab === "log") body = <LogTab logs={props.logs} onRetry={refresh} />;
  if (tab === "backups") body = <BackupsTab />;
  if (tab === "companies") body = <CompaniesTab />;

  return (
    <div className="mx-auto flex max-w-[1200px] flex-col gap-5">
      <div>
        <h1 className="text-[26px] font-semibold tracking-tight">Config</h1>
        <p className="text-sm text-ink-2">Set up {settings.companyName} the way your team works.</p>
      </div>
      <div className="grid gap-5 lg:grid-cols-[230px_1fr]">
        <nav className="flex gap-1 overflow-x-auto lg:flex-col">
          {tabs.map(({ key, label, icon: Icon, sub }) => (
            <Link key={key} href={`/settings?tab=${key}`} scroll={false}
              className={cx("flex shrink-0 items-start gap-2.5 rounded-xl px-3 py-2.5 transition-colors", tab === key ? "bg-surface ring-1 ring-line" : "hover:bg-surface/60")}>
              <Icon size={17} className={cx("mt-0.5", tab === key ? "text-brand" : "text-ink-3")} />
              <span>
                <span className={cx("block text-sm", tab === key ? "font-semibold" : "text-ink-2")}>{label}</span>
                <span className="hidden text-xs text-ink-3 lg:block">{sub}</span>
              </span>
            </Link>
          ))}
        </nav>
        <div className="min-w-0">{body}</div>
      </div>
    </div>
  );
}

export function Panel({ title, sub, children, actions }: { title: string; sub?: ReactNode; children: ReactNode; actions?: ReactNode }) {
  return (
    <section className="rounded-2xl border border-line bg-surface">
      <header className="flex flex-wrap items-start justify-between gap-3 border-b border-line px-5 py-4">
        <div>
          <h2 className="text-[15px] font-semibold">{title}</h2>
          {sub && <p className="mt-0.5 text-[13px] text-ink-2">{sub}</p>}
        </div>
        {actions}
      </header>
      <div className="px-5 py-5">{children}</div>
    </section>
  );
}
