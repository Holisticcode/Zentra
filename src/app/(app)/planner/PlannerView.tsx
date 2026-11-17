"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ChevronLeft, ChevronRight, Copy, Download, FileText, Pencil, Plus, Search, Share2, Trash2, X } from "lucide-react";
import { Avatar, Button, Input, Label, Modal, Select, api, cx, useToast } from "@/components/ui";
import { useWorkspace } from "@/components/workspace";
import { KINDS, Legend, PlanBoard, addDays, iso, rangeLabel, rangeOf, type Mode, type PlanDay, type PlanFile, type PlanItem } from "./PlanBoard";

type Project = { id: string; name: string; status: string; priority: string; clientName: string | null; ownerId: string | null; color: string; memberIds: string[]; plannedInRange: number; shares: number };
type Plan = { project: Project; items: PlanItem[]; days: PlanDay[]; files: PlanFile[] };
const STATUS: Record<string, { label: string; cls: string }> = {
  live: { label: "Live", cls: "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300" },
  paused: { label: "Paused", cls: "bg-amber-500/15 text-amber-800 dark:text-amber-200" },
  done: { label: "Done", cls: "bg-surface-2 text-ink-2" },
};
const PRIORITY: Record<string, { label: string; cls: string }> = {
  critical: { label: "Critical", cls: "text-danger font-semibold" }, high: { label: "High", cls: "text-amber-700 dark:text-amber-300 font-semibold" },
  normal: { label: "Normal", cls: "text-ink-2" }, low: { label: "Low", cls: "text-ink-3" },
};
const localDT = (isoStr: string | null) => { if (!isoStr) return ""; const d = new Date(isoStr); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16); };
const fileSize = (n: number) => (n < 1024 ? `${n} B` : n < 1048576 ? `${Math.round(n / 1024)} KB` : `${(n / 1048576).toFixed(1)} MB`);

export function PlannerView() {
  const ws = useWorkspace();
  const toast = useToast();
  const router = useRouter();
  const params = useSearchParams();
  const [mode, setMode] = useState<Mode>("week");
  const [cursor, setCursor] = useState(() => { const d = params.get("date"); return d ? new Date(d + "T09:00:00") : new Date(); });
  const [projects, setProjects] = useState<Project[] | null>(null);
  const [pid, setPid] = useState<string | null>(params.get("project"));
  const [plan, setPlan] = useState<Plan | null>(null);
  const [q, setQ] = useState("");
  const [item, setItem] = useState<Partial<PlanItem> | null>(null);
  const [editProject, setEditProject] = useState<Partial<Project> | null>(null);
  const [sharing, setSharing] = useState(false);
  const [dayModal, setDayModal] = useState<{ day: string; kind: "note" | "reminder" | "files" } | null>(null);
  const range = useMemo(() => rangeOf(mode, cursor), [mode, cursor]);
  const canManager = ws.me.role === "owner" || (ws.me.perms.planner ?? 0) >= 2 || plan?.project.ownerId === ws.me.id;

  const loadProjects = useCallback(() => {
    const w = rangeOf("week", cursor);
    return api<Project[]>(`/api/planner?from=${w.from}&to=${w.to}`).then((p) => { setProjects(p); setPid((cur) => cur && p.some((x) => x.id === cur) ? cur : p[0]?.id ?? null); }).catch((e) => toast(e.message, "error"));
  }, [cursor, toast]);
  const loadPlan = useCallback(() => {
    if (!pid) { setPlan(null); return; }
    api<Plan>(`/api/planner/${pid}?from=${range.from}&to=${range.to}`).then(setPlan).catch((e) => toast(e.message, "error"));
  }, [pid, range.from, range.to, toast]);
  useEffect(() => { loadProjects(); }, [loadProjects]);
  useEffect(() => { loadPlan(); }, [loadPlan]);
  useEffect(() => { if (pid) router.replace(`/planner?project=${pid}&date=${iso(cursor)}`, { scroll: false }); }, [pid, cursor]); // eslint-disable-line react-hooks/exhaustive-deps

  const move = (n: number) => setCursor((c) => (mode === "day" ? addDays(c, n) : mode === "week" ? addDays(c, 7 * n) : new Date(c.getFullYear(), c.getMonth() + n, 1)));
  const unit = mode === "day" ? "day" : mode === "week" ? "week" : "month";
  const member = (id: string | null) => ws.team.find((m) => m.id === id);
  const p = plan?.project;
  const shown = (projects ?? []).filter((x) => !q.trim() || `${x.name} ${x.clientName ?? ""}`.toLowerCase().includes(q.trim().toLowerCase()));

  const setDay = async (day: string, b: Record<string, unknown>) => {
    try { await api(`/api/planner/${pid}`, { method: "PUT", json: { day, ...b } }); loadPlan(); }
    catch (e) { toast((e as Error).message, "error"); }
  };
  const moveItem = async (id: string, day: string) => {
    setPlan((x) => x && { ...x, items: x.items.map((i) => (i.id === id ? { ...i, day } : i)) });
    try { await api(`/api/planner/items/${id}`, { method: "PATCH", json: { day } }); } catch (e) { toast((e as Error).message, "error"); loadPlan(); }
  };

  return (
    <div className="mx-auto grid max-w-[1700px] gap-4 xl:grid-cols-[290px_1fr] [&>*]:min-w-0">
      <aside className="flex flex-col gap-2.5">
        <div className="flex items-center justify-between gap-2">
          <h1 className="text-[22px] font-semibold tracking-tight">Projects</h1>
          <Button size="sm" icon={<Plus size={14} />} onClick={() => setEditProject({ status: "live", priority: "normal", memberIds: ws.me.id ? [ws.me.id] : [], ownerId: ws.me.id })}>New project</Button>
        </div>
        <label className="relative"><Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-3" /><span className="sr-only">Search projects</span>
          <Input className="pl-8" placeholder="Search projects" value={q} onChange={(e) => setQ(e.target.value)} /></label>
        <ul className="flex flex-col gap-1">
          {shown.map((x) => (
            <li key={x.id}>
              <button onClick={() => setPid(x.id)} aria-current={pid === x.id}
                className={cx("w-full rounded-xl border-l-[3px] px-3.5 py-2.5 text-left transition-colors", pid === x.id ? "border-brand bg-brand-softer" : "border-transparent hover:bg-surface-2")}>
                <span className="block font-semibold">{x.name}</span>
                <span className="block text-[13px] text-ink-2">{x.clientName || member(x.ownerId)?.name || "—"}</span>
                <span className="block text-[12.5px] text-ink-3">{x.plannedInRange ? `${x.plannedInRange} planned this week` : "Nothing planned this week"}</span>
              </button>
            </li>
          ))}
          {projects && !shown.length && <li className="px-3 py-6 text-center text-sm text-ink-2">{q ? "No projects match." : "Create a project to start planning."}</li>}
        </ul>
      </aside>

      <section className="flex min-w-0 flex-col gap-3">
        {!p ? <p className="py-24 text-center text-sm text-ink-2">{projects?.length === 0 ? "No projects yet — create one on the left." : "Loading…"}</p> : (
          <>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="flex flex-wrap items-center gap-2 text-[24px] font-semibold tracking-tight">
                  {p.name}<span className={cx("rounded-full px-2.5 py-0.5 text-[13px] font-medium", STATUS[p.status]?.cls)}>● {STATUS[p.status]?.label}</span>
                  <button onClick={() => setEditProject(p)} className="rounded p-1 text-ink-3 hover:bg-surface-2 hover:text-ink" aria-label="Edit project"><Pencil size={15} /></button>
                </h2>
                <p className="text-[14px] text-ink-2">
                  {[p.clientName, member(p.ownerId) ? `Owner ${member(p.ownerId)!.name}` : null].filter(Boolean).join(" · ")}
                  {" · "}<span className={PRIORITY[p.priority]?.cls}>{PRIORITY[p.priority]?.label}</span>
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="flex items-center">
                {p.memberIds.slice(0, 6).map((id, i) => <span key={id} className={cx(i && "-ml-2", "rounded-full ring-2 ring-canvas")} title={member(id)?.name}><Avatar name={member(id)?.name} color={member(id)?.color} size={32} /></span>)}
                <button onClick={() => setEditProject(p)} className="ml-1 grid size-8 place-items-center rounded-full border border-dashed border-line-strong text-ink-2 hover:border-brand hover:text-brand" aria-label="Add people to this project"><Plus size={14} /></button>
              </span>
              <div className="flex rounded-xl border border-line bg-surface p-0.5" role="group" aria-label="View">
                {(["day", "week", "month"] as const).map((m) => <button key={m} onClick={() => setMode(m)} aria-pressed={mode === m} className={cx("rounded-lg px-3.5 py-1.5 text-[14px] capitalize", mode === m ? "bg-surface-2 font-semibold shadow-sm" : "text-ink-2")}>{m}</button>)}
              </div>
              <div className="flex items-center rounded-xl border border-line bg-surface p-0.5 text-[14px]">
                <button onClick={() => move(-1)} className="flex items-center gap-1 rounded-lg px-2.5 py-1.5 hover:bg-surface-2"><ChevronLeft size={15} /><span className="hidden sm:inline">Previous {unit}</span></button>
                <button onClick={() => setCursor(new Date())} className="rounded-lg px-2.5 py-1.5 hover:bg-surface-2">Today</button>
                <button onClick={() => move(1)} className="flex items-center gap-1 rounded-lg px-2.5 py-1.5 hover:bg-surface-2"><span className="hidden sm:inline">Next {unit}</span><ChevronRight size={15} /></button>
              </div>
              <label><span className="sr-only">Go to date</span><Input type="date" value={iso(cursor)} onChange={(e) => e.target.value && setCursor(new Date(e.target.value + "T09:00:00"))} className="!h-9 !w-40 text-[13px]" /></label>
              <span className="text-[16px] font-semibold">{rangeLabel(mode, cursor)}</span>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button icon={<Share2 size={15} />} onClick={() => setSharing(true)}>Share planner ({p ? (projects?.find((x) => x.id === p.id)?.shares ?? 0) : 0})</Button>
              <Button variant="primary" icon={<Plus size={15} />} onClick={() => setItem({ day: mode === "day" ? iso(cursor) : iso(new Date()) >= range.from && iso(new Date()) <= range.to ? iso(new Date()) : range.from, kind: "post" })}>Add to plan</Button>
            </div>

            <PlanBoard mode={mode} cursor={cursor} items={plan!.items} days={plan!.days} files={plan!.files}
              onAdd={(day) => setItem({ day, kind: "post" })} onOpenItem={(i) => setItem(i)} onDay={(d) => { setCursor(d); setMode("day"); }}
              onFiles={(day) => setDayModal({ day, kind: "files" })} onReminder={(day) => setDayModal({ day, kind: "reminder" })} onNote={(day) => setDayModal({ day, kind: "note" })}
              onApprove={(day, who, v) => setDay(day, { [who]: v })} canManager={canManager} canClient onMove={moveItem} />
            <Legend />
          </>
        )}
      </section>

      {item && pid && <ItemModal pid={pid} item={item} onClose={() => setItem(null)} onSaved={() => { setItem(null); loadPlan(); loadProjects(); }} />}
      {editProject && <ProjectModal p={editProject} onClose={() => setEditProject(null)} onSaved={(id) => { setEditProject(null); setPid(id); loadProjects().then(loadPlan); }} />}
      {sharing && p && <ShareModal project={p} onClose={() => { setSharing(false); loadProjects(); }} />}
      {dayModal && plan && pid && <DayModal pid={pid} m={dayModal} row={plan.days.find((d) => d.day === dayModal.day)} files={plan.files.filter((f) => f.day === dayModal.day)}
        onClose={() => setDayModal(null)} onChanged={loadPlan} setDay={setDay} />}
    </div>
  );
}

function ItemModal({ pid, item, onClose, onSaved }: { pid: string; item: Partial<PlanItem>; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [f, setF] = useState<Partial<PlanItem>>(item);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    const body = { title: f.title, kind: f.kind, day: f.day, atTime: f.atTime ?? "", notes: f.notes ?? "", done: !!f.done, remindAt: f.remindAt || null };
    try {
      if (f.id) await api(`/api/planner/items/${f.id}`, { method: "PATCH", json: body });
      else await api(`/api/planner/${pid}`, { method: "POST", json: body });
      onSaved();
    } catch (e) { toast((e as Error).message, "error"); }
    setBusy(false);
  };
  const del = async () => { if (!f.id || !confirm("Remove this from the plan?")) return; try { await api(`/api/planner/items/${f.id}`, { method: "DELETE" }); onSaved(); } catch (e) { toast((e as Error).message, "error"); } };
  return (
    <Modal open onClose={onClose} title={f.id ? "Edit plan item" : "Add to plan"} width={520}
      footer={<>{f.id && <Button variant="ghost" icon={<Trash2 size={14} />} onClick={del} className="mr-auto">Remove</Button>}<Button onClick={onClose}>Cancel</Button><Button variant="primary" disabled={!f.title?.trim() || busy} onClick={save}>{f.id ? "Save" : "Add to plan"}</Button></>}>
      <form className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); save(); }}>
        <div role="radiogroup" aria-label="Type" className="flex flex-wrap gap-1.5">
          {Object.entries(KINDS).map(([k, v]) => (
            <button type="button" key={k} role="radio" aria-checked={f.kind === k} onClick={() => setF({ ...f, kind: k })}
              className={cx("inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[13px]", f.kind === k ? "border-transparent text-white" : "border-line text-ink-2 hover:border-line-strong")}
              style={f.kind === k ? { background: v.color } : undefined}>
              <span className="size-2 rounded-full" style={{ background: f.kind === k ? "white" : v.color }} />{v.label}
            </button>
          ))}
        </div>
        <div><Label>Title</Label><Input autoFocus value={f.title ?? ""} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="e.g. Reel — student testimonial" /></div>
        <div className="grid grid-cols-2 gap-3">
          <div><Label>Date</Label><Input type="date" value={f.day ?? ""} onChange={(e) => setF({ ...f, day: e.target.value })} /></div>
          <div><Label hint="optional">Time</Label><Input type="time" value={f.atTime ?? ""} onChange={(e) => setF({ ...f, atTime: e.target.value })} /></div>
        </div>
        <div><Label hint="caption, links, brief">Notes</Label>
          <textarea rows={4} value={f.notes ?? ""} onChange={(e) => setF({ ...f, notes: e.target.value })} className="w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm outline-none focus:border-brand focus:ring-3 focus:ring-brand/15" /></div>
        <div className="grid grid-cols-2 items-end gap-3">
          <div><Label hint="optional">Remind the team</Label><Input type="datetime-local" value={localDT(f.remindAt ?? null)} onChange={(e) => setF({ ...f, remindAt: e.target.value ? new Date(e.target.value).toISOString() : null })} /></div>
          <label className="flex items-center gap-2 pb-2 text-sm"><input type="checkbox" className="size-4 accent-[var(--brand)]" checked={!!f.done} onChange={(e) => setF({ ...f, done: e.target.checked })} />Done / published</label>
        </div>
        <button hidden />
      </form>
    </Modal>
  );
}

function ProjectModal({ p, onClose, onSaved }: { p: Partial<Project>; onClose: () => void; onSaved: (id: string) => void }) {
  const ws = useWorkspace();
  const toast = useToast();
  const [f, setF] = useState<Partial<Project>>({ memberIds: [], ...p });
  const save = async () => {
    try { const r = await api<{ id: string }>("/api/planner", { method: "POST", json: f }); onSaved(r.id); }
    catch (e) { toast((e as Error).message, "error"); }
  };
  const ids = f.memberIds ?? [];
  return (
    <Modal open onClose={onClose} title={f.id ? `Edit ${p.name}` : "New project"} width={540}
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" disabled={!f.name?.trim()} onClick={save}>{f.id ? "Save" : "Create project"}</Button></>}>
      <div className="flex flex-col gap-3">
        <div><Label>Project name</Label><Input autoFocus value={f.name ?? ""} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="e.g. Therenova" /></div>
        <div className="grid grid-cols-2 gap-3">
          <div><Label hint="optional">Client</Label><Input value={f.clientName ?? ""} onChange={(e) => setF({ ...f, clientName: e.target.value })} /></div>
          <div><Label>Owner</Label><Select value={f.ownerId ?? ""} onChange={(e) => setF({ ...f, ownerId: e.target.value || null })}><option value="">—</option>{ws.team.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</Select></div>
          <div><Label>Status</Label><Select value={f.status ?? "live"} onChange={(e) => setF({ ...f, status: e.target.value })}>{Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</Select></div>
          <div><Label>Priority</Label><Select value={f.priority ?? "normal"} onChange={(e) => setF({ ...f, priority: e.target.value })}>{Object.entries(PRIORITY).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</Select></div>
        </div>
        <div>
          <Label hint="they get this project's reminders and client approvals">Team on this project</Label>
          <div className="flex max-h-48 flex-wrap gap-1.5 overflow-y-auto">
            {ws.team.filter((m) => m.active !== false).map((m) => {
              const on = ids.includes(m.id);
              return (
                <button type="button" key={m.id} onClick={() => setF({ ...f, memberIds: on ? ids.filter((x) => x !== m.id) : [...ids, m.id] })}
                  className={cx("flex items-center gap-1.5 rounded-full border py-0.5 pl-0.5 pr-2.5 text-[13px]", on ? "border-brand bg-brand-soft text-brand-ink" : "border-line text-ink-2")}>
                  <Avatar name={m.name} color={m.color} size={20} />{m.name}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </Modal>
  );
}

type Share = { id: string; name: string; email: string | null; canApprove: boolean; createdAt: string; lastViewedAt: string | null };
function ShareModal({ project, onClose }: { project: Project; onClose: () => void }) {
  const toast = useToast();
  const [list, setList] = useState<Share[] | null>(null);
  const [f, setF] = useState({ name: project.clientName ?? "", email: "", canApprove: true });
  const [link, setLink] = useState<string | null>(null);
  const load = useCallback(() => api<Share[]>(`/api/planner/${project.id}/shares`).then(setList).catch(() => {}), [project.id]);
  useEffect(() => { load(); }, [load]);
  const create = async () => {
    try { const r = await api<{ url: string }>(`/api/planner/${project.id}/shares`, { method: "POST", json: f }); setLink(r.url); setF({ name: "", email: "", canApprove: true }); load(); }
    catch (e) { toast((e as Error).message, "error"); }
  };
  const revoke = async (s: Share) => {
    if (!confirm(`Stop ${s.name}'s link from working?`)) return;
    try { await api(`/api/planner/${project.id}/shares?share=${s.id}`, { method: "DELETE" }); load(); } catch (e) { toast((e as Error).message, "error"); }
  };
  return (
    <Modal open onClose={onClose} title={`Share ${project.name}'s planner`} width={560} footer={<Button onClick={onClose}>Done</Button>}>
      <p className="mb-3 text-sm text-ink-2">A share link shows only this project&apos;s plan — no other projects, leads or company data. Clients can view it, open attached files and approve days. No sign-in needed; you can stop a link at any time.</p>
      {link && (
        <div className="mb-4 rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3">
          <p className="mb-1.5 text-[13px] font-semibold text-emerald-900 dark:text-emerald-200">Link ready — copy it now; it won&apos;t be shown again.</p>
          <div className="flex gap-2"><Input readOnly value={link} onFocus={(e) => e.target.select()} aria-label="Share link" />
            <Button icon={<Copy size={14} />} onClick={() => { navigator.clipboard?.writeText(link).then(() => toast("Link copied")).catch(() => {}); }}>Copy</Button></div>
        </div>
      )}
      <form onSubmit={(e) => { e.preventDefault(); create(); }} className="grid gap-2 rounded-xl border border-line p-3 sm:grid-cols-[1fr_1fr_auto]">
        <Input placeholder="Who it's for (e.g. Param — client)" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} aria-label="Name" />
        <Input placeholder="Email (optional)" type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} aria-label="Email" />
        <Button variant="primary" disabled={!f.name.trim()}>Create link</Button>
        <label className="flex items-center gap-2 text-[13px] text-ink-2 sm:col-span-3"><input type="checkbox" className="size-4 accent-[var(--brand)]" checked={f.canApprove} onChange={(e) => setF({ ...f, canApprove: e.target.checked })} />They can approve days as the client</label>
      </form>
      <ul className="mt-3 divide-y divide-line rounded-xl border border-line">
        {(list ?? []).map((s) => (
          <li key={s.id} className="flex items-center gap-3 px-3 py-2.5">
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">{s.name}{s.email && <span className="font-normal text-ink-3"> · {s.email}</span>}</p>
              <p className="text-[12px] text-ink-3">{s.canApprove ? "Can approve" : "View only"} · {s.lastViewedAt ? `last opened ${new Date(s.lastViewedAt).toLocaleString("en-AU", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}` : "not opened yet"}</p>
            </div>
            <Button size="sm" variant="ghost" onClick={() => revoke(s)}>Stop link</Button>
          </li>
        ))}
        {list?.length === 0 && <li className="px-3 py-4 text-center text-sm text-ink-3">Not shared with anyone yet.</li>}
      </ul>
    </Modal>
  );
}

function DayModal({ pid, m, row, files, onClose, onChanged, setDay }: {
  pid: string; m: { day: string; kind: "note" | "reminder" | "files" }; row?: PlanDay; files: PlanFile[];
  onClose: () => void; onChanged: () => void; setDay: (day: string, b: Record<string, unknown>) => Promise<void>;
}) {
  const toast = useToast();
  const [note, setNote] = useState(row?.note ?? "");
  const [remind, setRemind] = useState(localDT(row?.remindAt ?? null) || `${m.day}T09:00`);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const label = new Date(m.day + "T00:00:00").toLocaleDateString("en-AU", { weekday: "long", day: "numeric", month: "long" });
  const upload = async (list: FileList | null) => {
    if (!list?.length) return;
    setBusy(true);
    try {
      const fd = new FormData(); fd.set("day", m.day); [...list].forEach((f) => fd.append("file", f));
      const res = await fetch(`/api/planner/${pid}/files`, { method: "POST", body: fd });
      if (!res.ok) throw new Error((await res.json()).error ?? "Couldn't attach the file.");
      onChanged();
    } catch (e) { toast((e as Error).message, "error"); }
    finally { setBusy(false); if (input.current) input.current.value = ""; }
  };
  const remove = async (f: PlanFile) => { if (!confirm(`Remove ${f.name}?`)) return; try { await api(`/api/planner/${pid}/files?file=${f.id}`, { method: "DELETE" }); onChanged(); } catch (e) { toast((e as Error).message, "error"); } };
  const title = m.kind === "files" ? `Files · ${label}` : m.kind === "note" ? `Note · ${label}` : `Reminder · ${label}`;
  return (
    <Modal open onClose={onClose} title={title} width={480}
      footer={m.kind === "files" ? <Button onClick={onClose}>Done</Button> : <>
        {m.kind === "reminder" && row?.remindAt && <Button variant="ghost" className="mr-auto" onClick={async () => { await setDay(m.day, { remindAt: null }); onClose(); }}>Clear reminder</Button>}
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="primary" onClick={async () => { await setDay(m.day, m.kind === "note" ? { note } : { remindAt: new Date(remind).toISOString() }); onClose(); }}>Save</Button></>}>
      {m.kind === "note" && <textarea autoFocus rows={6} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Anything the team (and the client, on the share link) should know about this day" className="w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm outline-none focus:border-brand focus:ring-3 focus:ring-brand/15" />}
      {m.kind === "reminder" && <><Label>Remind everyone on this project at</Label><Input type="datetime-local" value={remind} onChange={(e) => setRemind(e.target.value)} /></>}
      {m.kind === "files" && (
        <div className="flex flex-col gap-2">
          <ul className="divide-y divide-line rounded-xl border border-line">
            {files.map((f) => (
              <li key={f.id} className="flex items-center gap-2.5 px-3 py-2">
                <FileText size={15} className="text-ink-3" />
                <a href={`/api/planner/${pid}/files/${f.id}?view=1`} target="_blank" rel="noopener noreferrer" className="min-w-0 flex-1 truncate text-sm hover:underline">{f.name}</a>
                <span className="text-[12px] text-ink-3">{fileSize(f.size)}</span>
                <a href={`/api/planner/${pid}/files/${f.id}`} className="rounded p-1 text-ink-3 hover:text-ink" aria-label={`Download ${f.name}`}><Download size={14} /></a>
                <button onClick={() => remove(f)} className="rounded p-1 text-ink-3 hover:text-danger" aria-label={`Remove ${f.name}`}><X size={14} /></button>
              </li>
            ))}
            {!files.length && <li className="px-3 py-4 text-center text-sm text-ink-3">No files for this day yet.</li>}
          </ul>
          <input ref={input} type="file" multiple hidden onChange={(e) => upload(e.target.files)} />
          <Button icon={<Plus size={14} />} disabled={busy} onClick={() => input.current?.click()}>{busy ? "Attaching…" : files.length ? "Add another file" : "Attach a file"}</Button>
        </div>
      )}
    </Modal>
  );
}
