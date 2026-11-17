"use client";
import { useState } from "react";
import { Plus, ShieldCheck, Trash2 } from "lucide-react";
import { Button, Input, api, cx, useToast } from "@/components/ui";
import type { Role, TeamMember } from "@/db/schema";
import { MODULES } from "@/lib/permissions";
import { Panel } from "./SettingsView";

const GROUPS = [...new Set(MODULES.map((m) => m.group))];
const GROUP_LABEL: Record<string, string> = { Overview: "Overview pages", Sales: "Sales pages", Work: "Work pages", Config: "Config pages" };

export function RolesTab({ roles, team, onChange }: { roles: Role[]; team: TeamMember[]; onChange: () => void }) {
  const [sel, setSel] = useState<string | "new">(roles[0]?.id ?? "new");
  const current = roles.find((r) => r.id === sel);
  const [draft, setDraft] = useState<{ name: string; permissions: Record<string, number> }>(() => current ? { name: current.name, permissions: { ...current.permissions } } : { name: "", permissions: {} });
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const pick = (id: string | "new") => {
    setSel(id);
    const r = roles.find((x) => x.id === id);
    setDraft(r ? { name: r.name, permissions: { ...r.permissions } } : { name: "", permissions: { dashboard: 1, leads: 1, pipeline: 1, followups: 1, tasks: 1, calendar: 1, messages: 2, email: 2 } });
  };
  // Pages that show leads need Leads access; switching Leads off hides them too.
  const setLevel = (key: string, v: number) => setDraft((d) => {
    const p = { ...d.permissions, [key]: v };
    const mod = MODULES.find((m) => m.key === key);
    if (mod?.needs && v > 0 && !(p[mod.needs] > 0)) p[mod.needs] = 1;
    if (v === 0) for (const m of MODULES) if (m.needs === key) p[m.key] = 0;
    return { ...d, permissions: p };
  });
  const dirty = !current || current.name !== draft.name || MODULES.some((m) => (current.permissions[m.key] ?? 0) !== (draft.permissions[m.key] ?? 0));
  const people = (id: string) => team.filter((m) => m.roleId === id && m.role !== "owner").length;

  const save = async () => {
    setBusy(true);
    try {
      const r = await api<Role>("/api/config/roles", { method: "POST", json: { id: current?.id, ...draft } });
      toast(current ? "Role saved — applies on their next click" : "Role added");
      onChange(); setSel(r.id);
    } catch (e) { toast((e as Error).message, "error"); }
    setBusy(false);
  };
  const remove = async () => {
    if (!current || !confirm(`Delete the ${current.name} role?`)) return;
    try { await api(`/api/config/roles?id=${current.id}`, { method: "DELETE" }); toast("Role deleted"); onChange(); pick(roles.find((r) => r.id !== current.id)?.id ?? "new"); }
    catch (e) { toast((e as Error).message, "error"); }
  };

  return (
    <Panel title="Roles & permissions" sub="A role decides which parts of Zentra someone sees, and whether they see only their own records or everyone's. Owners always have everything.">
      <div className="grid gap-5 lg:grid-cols-[220px_1fr]">
        <div className="flex flex-col gap-1">
          {roles.map((r) => (
            <button key={r.id} onClick={() => pick(r.id)} className={cx("flex items-center justify-between rounded-lg px-3 py-2 text-left text-sm", sel === r.id ? "bg-brand-soft font-semibold text-brand-ink" : "hover:bg-surface-2")}>
              <span className="flex items-center gap-2"><ShieldCheck size={15} className="opacity-60" />{r.name}</span>
              <span className="text-xs text-ink-3 tnum">{people(r.id)}</span>
            </button>
          ))}
          <button onClick={() => pick("new")} className={cx("mt-1 flex items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-brand", sel === "new" && "bg-brand-soft")}><Plus size={15} /> New role</button>
        </div>
        <div>
          <div className="mb-4 flex flex-wrap items-end gap-3">
            <label className="min-w-56 flex-1">
              <span className="mb-1.5 block text-[13px] font-medium">Role name</span>
              <Input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} placeholder="e.g. Counsellor, HOD Sales" />
            </label>
            {current && <Button variant="ghost" icon={<Trash2 size={14} />} onClick={remove}>Delete</Button>}
            <Button variant="primary" disabled={!dirty || !draft.name.trim() || busy} onClick={save}>{current ? "Save role" : "Add role"}</Button>
          </div>
          <div className="flex flex-col gap-4">
            {GROUPS.map((g) => (
              <section key={g} className="overflow-hidden rounded-xl border border-line">
                <h3 className="border-b border-line bg-surface-2 px-4 py-2 text-[13px] font-semibold text-ink-2">{GROUP_LABEL[g] ?? g}</h3>
                {MODULES.filter((m) => m.group === g).map((m, i) => {
                  const v = draft.permissions[m.key] ?? 0;
                  const levels = m.levels.map((l, idx) => ({ l, idx })).filter((x, idx, arr) => arr.findIndex((y) => y.l === x.l) === idx);
                  const needs = m.needs ? MODULES.find((x) => x.key === m.needs)?.label : null;
                  return (
                    <div key={m.key} className={cx("flex flex-wrap items-center justify-between gap-3 px-4 py-2.5", i % 2 && "bg-surface-2/50")}>
                      <span className="min-w-0 text-sm">
                        {m.label}
                        {(m.help || needs) && <span className="block text-xs text-ink-3">{m.help ?? `Also gives ${needs} access`}</span>}
                      </span>
                      <div role="radiogroup" aria-label={m.label} className="flex rounded-lg border border-line bg-surface p-0.5">
                        {levels.map(({ l, idx }) => {
                          const target = idx === 1 && m.levels[2] === m.levels[1] ? 2 : idx;
                          const on = v === target || (v > 0 && idx > 0 && m.levels[v] === l);
                          return (
                            <button key={idx} role="radio" aria-checked={on} onClick={() => setLevel(m.key, target)}
                              className={cx("rounded-md px-2.5 py-1 text-[12.5px] transition-colors", on ? (idx === 0 ? "bg-surface-2 font-medium text-ink" : "bg-brand text-white") : "text-ink-2 hover:text-ink")}>
                              {l}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </section>
            ))}
          </div>
        </div>
      </div>
    </Panel>
  );
}
