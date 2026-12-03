"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { CircleDot, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { Avatar, Button, Input, Label, Modal, Select, api, cx, useToast } from "@/components/ui";
import { useWorkspace } from "@/components/workspace";

type Project = {
  id: string; code: string | null; name: string; clientName: string | null; description: string | null; color: string;
  ownerId: string | null; startDate: string | null; endDate: string | null; status: string; priority: string; archived: boolean;
  memberIds: string[]; openTasks: number; openIssues: number; issues: number;
};
const STATUS: Record<string, { label: string; cls: string }> = {
  live: { label: "Active", cls: "bg-emerald-100 text-emerald-900 dark:bg-emerald-500/15 dark:text-emerald-300" },
  paused: { label: "On hold", cls: "bg-amber-100 text-amber-900 dark:bg-amber-500/15 dark:text-amber-200" },
  done: { label: "Completed", cls: "bg-surface-2 text-ink-2" },
};
const PRIORITY: Record<string, string> = { critical: "Critical", high: "High", normal: "Normal", low: "Low" };
const fmt = (d: string | null) => (d ? new Date(d + "T00:00:00").toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" }) : "—");
const today = () => new Date().toLocaleDateString("en-CA");

export function ProjectsView() {
  const ws = useWorkspace();
  const toast = useToast();
  const [rows, setRows] = useState<Project[] | null>(null);
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("open");
  const [owner, setOwner] = useState("");
  const [edit, setEdit] = useState<Partial<Project> | null>(null);
  const manageAll = (ws.me.perms.projects ?? 0) >= 2 || (ws.me.perms.tasks ?? 0) >= 2;
  const canEdit = (p: Project) => manageAll || p.ownerId === ws.me.id;
  const member = (id: string | null) => ws.team.find((m) => m.id === id);

  const load = useCallback(() => api<Project[]>("/api/projects").then(setRows).catch((e) => toast(e.message, "error")), [toast]);
  useEffect(() => { load(); }, [load]);

  const shown = useMemo(() => (rows ?? []).filter((p) => {
    if (status === "open" ? p.status === "done" || p.archived : status !== "all" && (p.status !== status || p.archived)) return false;
    if (owner && p.ownerId !== owner) return false;
    const s = q.trim().toLowerCase();
    return !s || [p.name, p.code, p.clientName].some((v) => v?.toLowerCase().includes(s));
  }), [rows, q, status, owner]);

  const del = async (p: Project) => {
    if (!confirm(`Delete ${p.name}?${p.issues ? ` Its ${p.issues} issue${p.issues === 1 ? "" : "s"} and plan are deleted too.` : ""} Its tasks stay, without a project.`)) return;
    try { await api(`/api/projects?id=${p.id}`, { method: "DELETE" }); toast("Project deleted"); load(); } catch (e) { toast((e as Error).message, "error"); }
  };

  return (
    <div className="mx-auto flex max-w-[1400px] flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2.5 text-[26px] font-semibold tracking-tight"><span className="h-7 w-1.5 rounded-full bg-gradient-to-b from-sky-500 to-indigo-500" />Projects</h1>
          <p className="text-sm text-ink-2">Every project with its owner and dates. Tasks, the planner and issues all hang off these.</p>
        </div>
        <Button variant="primary" icon={<Plus size={16} />} onClick={() => setEdit({ ownerId: ws.me.id, status: "live", priority: "normal", memberIds: [] })}>New project</Button>
      </div>

      <div className="flex flex-wrap items-end gap-3 rounded-2xl border border-line bg-surface p-3">
        <label className="relative min-w-60 flex-1">
          <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-3" />
          <span className="sr-only">Search projects</span>
          <Input className="h-10 pl-9" placeholder="Search name, code or client" value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
        <div className="w-44"><Label>Status</Label>
          <Select value={status} onChange={(e) => setStatus(e.target.value)} className="h-10">
            <option value="open">Active & on hold</option><option value="live">Active</option><option value="paused">On hold</option><option value="done">Completed</option><option value="all">All</option>
          </Select></div>
        <div className="w-48"><Label>Owner</Label>
          <Select value={owner} onChange={(e) => setOwner(e.target.value)} className="h-10">
            <option value="">Anyone</option>{ws.team.map((m) => <option key={m.id} value={m.id}>{m.id === ws.me.id ? "Me" : m.name}</option>)}
          </Select></div>
      </div>

      <div className="overflow-x-auto rounded-2xl border border-line bg-surface">
        <table className="w-full min-w-[980px] text-left text-[14px]">
          <thead className="border-b border-line bg-surface-2/60 text-[12.5px] font-semibold text-ink-2">
            <tr>
              <th className="px-4 py-3">Project</th><th className="px-3">Owner</th><th className="px-3">Start</th><th className="px-3">End</th>
              <th className="px-3">Status</th><th className="px-3 text-right">Open tasks</th><th className="px-3 text-right">Open issues</th><th className="px-3"><span className="sr-only">Actions</span></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows === null ? <tr><td colSpan={8} className="py-14 text-center text-ink-3">Loading projects…</td></tr>
              : !shown.length ? <tr><td colSpan={8} className="py-14 text-center text-ink-2">{rows.length ? "No projects match these filters." : "No projects yet. Create the first one to start tracking tasks and issues against it."}</td></tr>
              : shown.map((p) => {
                const late = p.endDate && p.endDate < today() && p.status !== "done";
                const o = member(p.ownerId);
                return (
                  <tr key={p.id} className="hover:bg-surface-2/50">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2.5">
                        <span className="h-8 w-1 shrink-0 rounded-full" style={{ background: p.color }} />
                        <div className="min-w-0">
                          <p className="truncate font-semibold">{p.name}</p>
                          <p className="truncate text-[12.5px] text-ink-3"><span className="font-mono">{p.code}</span>{p.clientName ? ` · ${p.clientName}` : ""}{p.priority !== "normal" ? ` · ${PRIORITY[p.priority]}` : ""}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-3">{o ? <span className="flex items-center gap-2"><Avatar name={o.name} color={o.color} size={22} />{o.name}</span> : <span className="text-ink-3">—</span>}</td>
                    <td className="px-3 whitespace-nowrap">{fmt(p.startDate)}</td>
                    <td className={cx("px-3 whitespace-nowrap", late && "font-medium text-danger")}>{fmt(p.endDate)}{late && <span className="block text-[12px]">Past end date</span>}</td>
                    <td className="px-3"><span className={cx("rounded-full px-2.5 py-0.5 text-[12.5px] font-medium", STATUS[p.status]?.cls)}>{p.archived ? "Archived" : STATUS[p.status]?.label}</span></td>
                    <td className="px-3 text-right tnum">{p.openTasks || <span className="text-ink-3">0</span>}</td>
                    <td className="px-3 text-right tnum">
                      <Link href={`/issues?p=p:${p.id}`} className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 hover:bg-surface-2" title="Open issues">
                        <CircleDot size={13} className={p.openIssues ? "text-amber-600" : "text-ink-3"} />{p.openIssues}
                      </Link>
                    </td>
                    <td className="px-3">
                      <div className="flex justify-end gap-0.5">
                        {canEdit(p) && <button onClick={() => setEdit(p)} className="grid size-8 place-items-center rounded-lg text-ink-2 hover:bg-surface-2 hover:text-ink" aria-label={`Edit ${p.name}`} title="Edit"><Pencil size={15} /></button>}
                        {canEdit(p) && <button onClick={() => del(p)} className="grid size-8 place-items-center rounded-lg text-ink-2 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/10" aria-label={`Delete ${p.name}`} title="Delete"><Trash2 size={15} /></button>}
                      </div>
                    </td>
                  </tr>
                );
              })}
          </tbody>
        </table>
      </div>
      {edit && <ProjectModal draft={edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); load(); }} />}
    </div>
  );
}

const COLORS = ["#5B47E0", "#0EA5E9", "#10B981", "#F59E0B", "#EF4444", "#EC4899", "#8B5CF6", "#64748B"];

export function ProjectModal({ draft, onClose, onSaved }: { draft: Partial<Project>; onClose: () => void; onSaved: (p: Project) => void }) {
  const ws = useWorkspace();
  const toast = useToast();
  const [f, setF] = useState<Partial<Project>>({ color: COLORS[0], ...draft });
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof Project>(k: K, v: Project[K]) => setF((x) => ({ ...x, [k]: v }));
  const save = async () => {
    setBusy(true);
    try {
      const p = await api<Project>("/api/projects", { method: "POST", json: {
        id: f.id, name: f.name, code: f.code ?? undefined, clientName: f.clientName ?? "", description: f.description ?? "", ownerId: f.ownerId ?? "",
        startDate: f.startDate ?? "", endDate: f.endDate ?? "", status: f.status, priority: f.priority, color: f.color, memberIds: f.memberIds ?? [],
      } });
      toast(f.id ? "Project saved" : `${p.code} created`); onSaved(p);
    } catch (e) { toast((e as Error).message, "error"); }
    setBusy(false);
  };
  const toggleMember = (id: string) => set("memberIds", (f.memberIds ?? []).includes(id) ? (f.memberIds ?? []).filter((x) => x !== id) : [...(f.memberIds ?? []), id]);
  return (
    <Modal open onClose={onClose} title={f.id ? `Edit ${draft.name}` : "New project"} width={640}
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" disabled={busy || !f.name?.trim()} onClick={save}>{f.id ? "Save" : "Create project"}</Button></>}>
      <form className="grid gap-3.5 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); if (f.name?.trim()) save(); }}>
        <div className="sm:col-span-2"><Label>Project name</Label><Input autoFocus value={f.name ?? ""} onChange={(e) => set("name", e.target.value)} placeholder="e.g. Website rebuild" /></div>
        <div><Label hint={f.id ? undefined : "Made for you if empty"}>Code</Label><Input value={f.code ?? ""} onChange={(e) => set("code", e.target.value)} placeholder="PRJ-004" className="font-mono" /></div>
        <div><Label hint="optional">Client</Label><Input value={f.clientName ?? ""} onChange={(e) => set("clientName", e.target.value)} /></div>
        <div><Label>Owner</Label>
          <Select value={f.ownerId ?? ""} onChange={(e) => set("ownerId", e.target.value || null)}>
            <option value="">No owner</option>{ws.team.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
          </Select></div>
        <div><Label>Status</Label>
          <Select value={f.status ?? "live"} onChange={(e) => set("status", e.target.value)}>{Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</Select></div>
        <div><Label>Start date</Label><Input type="date" value={f.startDate ?? ""} max={f.endDate ?? undefined} onChange={(e) => set("startDate", e.target.value || null)} /></div>
        <div><Label>End date</Label><Input type="date" value={f.endDate ?? ""} min={f.startDate ?? undefined} onChange={(e) => set("endDate", e.target.value || null)} /></div>
        <div><Label>Priority</Label>
          <Select value={f.priority ?? "normal"} onChange={(e) => set("priority", e.target.value)}>{Object.entries(PRIORITY).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></div>
        <div><Label>Colour</Label>
          <div className="flex h-10 items-center gap-1.5">
            {COLORS.map((c) => <button type="button" key={c} aria-label={`Colour ${c}`} onClick={() => set("color", c)} className="size-6 rounded-full" style={{ background: c, boxShadow: f.color === c ? `0 0 0 2px var(--surface), 0 0 0 4px ${c}` : undefined }} />)}
          </div></div>
        <div className="sm:col-span-2"><Label hint="optional">Description</Label>
          <textarea value={f.description ?? ""} onChange={(e) => set("description", e.target.value)} rows={3} className="w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm outline-none focus:border-brand focus:ring-3 focus:ring-brand/15" /></div>
        <fieldset className="sm:col-span-2">
          <legend className="mb-1.5 text-[13px] font-medium">Team</legend>
          <div className="flex flex-wrap gap-1.5">
            {ws.team.filter((m) => m.canLogin).map((m) => {
              const on = (f.memberIds ?? []).includes(m.id);
              return (
                <button type="button" key={m.id} onClick={() => toggleMember(m.id)} aria-pressed={on}
                  className={cx("flex items-center gap-1.5 rounded-full border py-0.5 pl-0.5 pr-2.5 text-[13px]", on ? "border-brand bg-brand-soft text-brand-ink" : "border-line text-ink-2 hover:border-line-strong")}>
                  <Avatar name={m.name} color={m.color} size={20} />{m.name}
                </button>
              );
            })}
          </div>
        </fieldset>
        <button hidden />
      </form>
    </Modal>
  );
}
