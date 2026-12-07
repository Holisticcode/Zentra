"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  Calendar as CalIcon, ChevronLeft, ChevronRight, Copy, Download, FileText, Flag, Hourglass, ChevronDown, Check, GanttChart, Kanban, List, Loader2, NotebookPen, Paperclip, Pause, Pencil, Pin, Lock, Play, Plus, Repeat, Search, SlidersHorizontal, StickyNote, Table2, Timer, Trash2, X,
} from "lucide-react";
import { Avatar, Button, Input, Label, Modal, Select, api, cx, useToast } from "@/components/ui";
import { useWorkspace } from "@/components/workspace";
import { DateRange } from "@/components/DateRange";
import { DONE_COLOR } from "@/lib/colors";

export type Task = {
  id: string; title: string; description: string | null; projectId: string | null; typeId: string | null; contactId: string | null; createdBy: string | null;
  status: string; priority: string; startDate: string | null; dueDate: string | null; closedAt: string | null; sort: number; createdAt: string;
  timeSec: number; assigneeIds: string[]; runningFor: { memberId: string; startedAt: string }[];
  repeatUnit: string | null; repeatEvery: number; repeatUntil: string | null;
  assignedAt: string | null; completedAt: string | null;
  noteCount?: number; lastNote?: string | null; fileCount?: number;
};
type TaskFile = { id: string; name: string; size: number; mime: string | null; uploadedBy: string | null; createdAt: string };
type Detail = Task & {
  entries: { id: string; memberId: string; startedAt: string; endedAt: string | null }[];
  comments: { id: string; author: string; body: string; createdAt: string; memberId: string | null; editedAt?: string | null; isDraft?: boolean }[];
  files: TaskFile[];
  /** Finished over 24 hours ago and you don't have full Task notes access. */
  notesHidden?: boolean;
  /** You can pin, edit pinned notes and delete notes. */
  canManageNotes?: boolean;
  /** Your running timer, which may be on another task. */
  myTimer: { taskId: string; title: string; startedAt: string } | null;
};
const fileSize = (n: number) => (n < 1024 ? `${n} B` : n < 1048576 ? `${Math.round(n / 1024)} KB` : `${(n / 1048576).toFixed(1)} MB`);
type Project = { id: string; name: string; color: string; archived: boolean };

export const STATUS: Record<string, { label: string; color: string }> = {
  todo: { label: "To do", color: "#94A3B8" },
  in_progress: { label: "In progress", color: "#3B82F6" },
  review: { label: "Review", color: "#A855F7" },
  done: { label: "Done", color: "#16A34A" },
  closed: { label: "Closed", color: "#475569" },
};
export const PRIORITY: Record<string, { label: string; color: string }> = {
  urgent: { label: "Urgent", color: "#DC2626" }, high: { label: "High", color: "#EA8A0C" }, normal: { label: "Normal", color: "#3B82F6" }, low: { label: "Low", color: "#94A3B8" },
};
const VIEWS = [
  { key: "board", label: "Board", icon: Kanban }, { key: "list", label: "List", icon: List }, { key: "calendar", label: "Calendar", icon: CalIcon },
  { key: "gantt", label: "Gantt", icon: GanttChart }, { key: "table", label: "Table", icon: Table2 },
];

export const hm = (sec: number) => { const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60); return h ? `${h}h ${String(m).padStart(2, "0")}m` : `${m}m`; };
const hms = (sec: number) => [Math.floor(sec / 3600), Math.floor((sec % 3600) / 60), sec % 60].map((x, i) => (i ? String(x).padStart(2, "0") : x)).join(":");
const today = () => new Date().toLocaleDateString("en-CA");
/** Earliest date at the top (due date, else start date); tasks without a date at the bottom. */
const byDate = (a: Task, b: Task) => (a.dueDate ?? a.startDate ?? "9999").localeCompare(b.dueDate ?? b.startDate ?? "9999") || a.sort - b.sort || b.createdAt.localeCompare(a.createdAt);
const REPEAT_LABEL: Record<string, [string, string]> = { day: ["day", "days"], weekday: ["weekday", "weekdays"], week: ["week", "weeks"], month: ["month", "months"] };
export const repeatText = (t: Pick<Task, "repeatUnit" | "repeatEvery">) => {
  if (!t.repeatUnit) return "";
  const [one, many] = REPEAT_LABEL[t.repeatUnit] ?? ["", ""];
  if (t.repeatEvery === 1) return t.repeatUnit === "day" ? "Daily" : t.repeatUnit === "weekday" ? "Every weekday" : t.repeatUnit === "week" ? "Weekly" : "Monthly";
  return `Every ${t.repeatEvery} ${t.repeatEvery === 1 ? one : many}`;
};
const fmtDay = (d: string | null) => (d ? new Date(d + "T00:00:00").toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" }) : "—");

function useTick(on: boolean) {
  const [, setN] = useState(0);
  useEffect(() => { if (!on) return; const t = setInterval(() => setN((n) => n + 1), 1000); return () => clearInterval(t); }, [on]);
}

export function StatusPill({ status }: { status: string }) {
  const s = STATUS[status] ?? STATUS.todo;
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11.5px] font-semibold uppercase tracking-wide"
      style={{ background: `color-mix(in oklab, ${s.color} 14%, var(--surface))`, color: `color-mix(in oklab, ${s.color} 80%, var(--ink))` }}>
      {status === "in_progress" ? <Loader2 size={12} className="opacity-70" /> : <span className="size-1.5 rounded-full" style={{ background: s.color }} />}{s.label}
    </span>
  );
}
export function PriorityFlag({ p }: { p: string }) {
  const x = PRIORITY[p] ?? PRIORITY.normal;
  return <span className="inline-flex items-center gap-1 text-[13px] font-medium" style={{ color: x.color }}><Flag size={13} fill={x.color} />{x.label}</span>;
}

export function TasksView() {
  const ws = useWorkspace();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const toast = useToast();
  const [tasks, setTasks] = useState<Task[] | null>(null);
  const [projects, setProjects] = useState<Project[]>([]);
  const [view, setView] = useState(() => params.get("view") ?? "board");
  const [q, setQ] = useState("");
  const [assignee, setAssignee] = useState("");
  const [project, setProject] = useState("");
  const [state, setState] = useState<"open" | "completed" | "all">(() => (["open", "completed", "all"].includes(params.get("show") ?? "") ? params.get("show") as "open" : "open"));
  const [from, setFrom] = useState(() => params.get("from") ?? "");
  const [to, setTo] = useState(() => params.get("to") ?? "");
  const closed = state !== "open";
  const [creating, setCreating] = useState<Partial<Task> | null>(null);
  const openId = params.get("task");
  const canAll = (ws.me.perms.tasks ?? 0) >= 2;

  const load = useCallback(() => {
    const p = new URLSearchParams({ state, ...(assignee ? { assignee } : {}), ...(project ? { project } : {}), ...(from ? { from } : {}), ...(to ? { to } : {}) });
    api<Task[]>(`/api/tasks?${p}`).then(setTasks).catch((e) => toast(e.message, "error"));
  }, [assignee, project, state, from, to, toast]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { api<Project[]>("/api/projects").then(setProjects).catch(() => {}); }, []);
  useEffect(() => { const t = setInterval(load, 30_000); return () => clearInterval(t); }, [load]);

  const setParam = (k: string, v: string | null) => {
    const p = new URLSearchParams(params.toString());
    if (v) p.set(k, v); else p.delete(k);
    router.replace(`${pathname}?${p}`, { scroll: false });
  };
  const switchView = (v: string) => { setView(v); setParam("view", v); };
  // Filters live in the address so a reload or a shared link keeps them.
  const setFilter = (k: "show" | "from" | "to", v: string) => {
    if (k === "show") setState(v as "open"); else if (k === "from") setFrom(v); else setTo(v);
    setParam(k, k === "show" && v === "open" ? null : v || null);
  };
  const range = (f: string, t: string) => {
    const p = new URLSearchParams(params.toString());
    if (f) p.set("from", f); else p.delete("from");
    if (t) p.set("to", t); else p.delete("to");
    setFrom(f); setTo(t); router.replace(`${pathname}?${p}`, { scroll: false });
  };
  const open = (id: string) => setParam("task", id);

  const shown = useMemo(() => (tasks ?? []).filter((t) => !q.trim() || t.title.toLowerCase().includes(q.trim().toLowerCase())).sort(byDate), [tasks, q]);
  const member = (id: string) => ws.team.find((m) => m.id === id);
  const proj = (id: string | null) => projects.find((p) => p.id === id);

  const patch = async (id: string, body: Record<string, unknown>) => {
    setTasks((ts) => ts?.map((t) => (t.id === id ? { ...t, ...body } as Task : t)) ?? null);
    try { await api(`/api/tasks/${id}`, { method: "PATCH", json: body }); load(); }
    catch (e) { toast((e as Error).message, "error"); load(); }
  };

  const clone = async (id: string) => {
    try { const c = await api<Task>(`/api/tasks/${id}`, { method: "POST", json: { action: "duplicate" } }); toast(`Cloned — “${c.title}”`); await load(); open(c.id); }
    catch (e) { toast((e as Error).message, "error"); }
  };
  const ctx = { tasks: shown, member, proj, open, patch, closed, state, clone, onNew: (d: Partial<Task>) => setCreating(d) };

  return (
    <div className="mx-auto flex max-w-[1500px] flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2.5 text-[26px] font-semibold tracking-tight"><span className="h-7 w-1.5 rounded-full bg-gradient-to-b from-emerald-500 to-amber-400" />Tasks</h1>
          <p className="text-sm text-ink-2">Assign work to anyone on your team. Your clock starts when you open a task you&apos;re on, keeps running at the top of every page, and stops when you pause or click <strong className="text-ink">Close task</strong>.</p>
        </div>
        <Button variant="primary" icon={<Plus size={16} />} onClick={() => setCreating({ assigneeIds: ws.me.id ? [ws.me.id] : [] })}>New task</Button>
      </div>

      <div className="flex gap-1 overflow-x-auto border-b border-line">
        {VIEWS.map(({ key, label, icon: Icon }) => (
          <button key={key} onClick={() => switchView(key)} className={cx("-mb-px flex items-center gap-2 border-b-2 px-3.5 py-2.5 text-[14px] font-medium", view === key ? "border-ink text-ink" : "border-transparent text-ink-2 hover:text-ink")}>
            <Icon size={16} /> {label}
          </button>
        ))}
      </div>

      <div className="flex flex-wrap items-end gap-3 rounded-2xl border border-line bg-surface p-3">
        <label className="relative min-w-60 flex-1">
          <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-3" />
          <span className="sr-only">Search tasks</span>
          <Input className="h-10 pl-9" placeholder="Search tasks" value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
        <div className="w-48"><Label>Assignee</Label>
          <Select value={assignee} onChange={(e) => setAssignee(e.target.value)} className="h-10">
            <option value="">{canAll ? "Everyone" : "Mine"}</option>
            {ws.me.id && <option value="me">Me</option>}
            {canAll && ws.team.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
          </Select></div>
        <div><Label>Show</Label>
          <div className="flex h-10 rounded-xl border border-line bg-surface-2 p-0.5" role="radiogroup" aria-label="Which tasks">
            {([["open", "Open"], ["completed", "Completed"], ["all", "All"]] as const).map(([k, l]) => (
              <button key={k} role="radio" aria-checked={state === k} onClick={() => setFilter("show", k)}
                className={cx("rounded-[10px] px-3.5 text-[13.5px] font-medium", state === k ? "bg-surface text-ink shadow-[0_1px_2px_rgb(0_0_0/0.08)]" : "text-ink-2 hover:text-ink")}>{l}</button>
            ))}
          </div></div>
        <DateRange from={from} to={to} onChange={range} />
        <div className="w-52"><Label>Project</Label>
          <Select value={project} onChange={(e) => setProject(e.target.value)} className="h-10">
            <option value="">All projects</option><option value="none">No project</option>
            {projects.filter((p) => !p.archived).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </Select></div>
        {canAll && <ProjectsButton projects={projects} onChange={() => api<Project[]>("/api/projects").then(setProjects)} />}
      </div>

      {tasks === null ? <p className="py-16 text-center text-sm text-ink-2">Loading tasks…</p> : (
        <>
          {view === "board" && <Board {...ctx} />}
          {view === "list" && <ListView {...ctx} />}
          {view === "calendar" && <MonthView {...ctx} />}
          {view === "gantt" && <Gantt {...ctx} />}
          {view === "table" && <TableView {...ctx} />}
        </>
      )}

      {openId && <TaskPanel id={openId} projects={projects} onClose={() => setParam("task", null)} onChanged={load} />}
      {creating && <NewTask draft={creating} projects={projects} onClose={() => setCreating(null)} onCreated={(t) => { setCreating(null); load(); open(t.id); }} />}
    </div>
  );
}

type Ctx = {
  tasks: Task[]; member: (id: string) => { id: string; name: string; color: string } | undefined; proj: (id: string | null) => Project | undefined;
  open: (id: string) => void; patch: (id: string, b: Record<string, unknown>) => void; closed: boolean; state: "open" | "completed" | "all"; onNew: (d: Partial<Task>) => void;
  clone: (id: string) => void;
};

/** "Time taken": from when the task was assigned until it was done or closed (still counting while open). */
function TimeTaken({ t, className }: { t: Pick<Task, "assignedAt" | "completedAt" | "status">; className?: string }) {
  const live = !!t.assignedAt && !t.completedAt;
  useTick(live);
  if (!t.assignedAt) return null;
  const sec = Math.max(0, Math.floor(((t.completedAt ? +new Date(t.completedAt) : Date.now()) - +new Date(t.assignedAt)) / 1000));
  const d = Math.floor(sec / 86400), h = Math.floor((sec % 86400) / 3600), m = Math.floor((sec % 3600) / 60);
  const text = d ? `${d}d ${h}h` : h ? `${h}h ${m}m` : `${m}m`;
  return (
    <span className={cx("inline-flex items-center gap-1 tnum", live ? "text-sky-700 dark:text-sky-300" : "text-ink-3", className)}
      title={t.completedAt ? `Took ${text} from assignment to completion` : `Assigned ${text} ago and still open`}>
      <Hourglass size={12} />{text}
    </span>
  );
}

function Assignees({ ids, member, max = 3 }: { ids: string[]; member: Ctx["member"]; max?: number }) {
  if (!ids.length) return <span className="text-ink-3">—</span>;
  return (
    <span className="flex items-center -space-x-1.5">
      {ids.slice(0, max).map((id) => { const m = member(id); return <Avatar key={id} name={m?.name ?? "?"} color={m?.color} size={24} className="ring-2 ring-surface" />; })}
      {ids.length > max && <span className="pl-2.5 text-xs text-ink-3">+{ids.length - max}</span>}
    </span>
  );
}
function Due({ t }: { t: Task }) {
  if (!t.dueDate) return <span className="text-ink-3">—</span>;
  const late = t.dueDate < today() && !["done", "closed"].includes(t.status);
  return <span className={cx(late && "font-medium text-danger")}>{fmtDay(t.dueDate)}</span>;
}
function Running({ t }: { t: Task }) {
  useTick(t.runningFor.length > 0);
  if (!t.runningFor.length) return null;
  const sec = Math.floor((Date.now() - +new Date(t.runningFor[0].startedAt)) / 1000);
  return <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/12 px-2 py-0.5 text-[11.5px] font-semibold text-emerald-700 dark:text-emerald-400"><Timer size={12} />{hms(sec)}</span>;
}

function Board({ tasks, member, proj, open, patch, state, onNew, clone }: Ctx) {
  const fin = (s: string) => s === "done" || s === "closed";
  // Open: the working columns plus Done (to drag into). Completed: Done and Closed. All: everything.
  const cols = Object.keys(STATUS).filter((s) => state === "all" || (state === "completed" ? fin(s) : s !== "closed"));
  const [over, setOver] = useState<string | null>(null);
  return (
    <div className="grid auto-cols-[minmax(260px,1fr)] grid-flow-col gap-3 overflow-x-auto pb-2">
      {cols.map((s) => {
        const list = tasks.filter((t) => t.status === s);
        return (
          <div key={s} onDragOver={(e) => { e.preventDefault(); setOver(s); }} onDragLeave={() => setOver(null)}
            onDrop={(e) => { setOver(null); const id = e.dataTransfer.getData("text/task"); if (id) patch(id, { status: s }); }}
            className={cx("flex min-h-[300px] flex-col rounded-2xl bg-surface-2/70 p-2 transition-colors", over === s && "bg-brand-soft")}>
            <div className="flex items-center justify-between px-2 py-1.5">
              <span className="flex items-center gap-2 text-[13px] font-semibold"><span className="size-2 rounded-full" style={{ background: STATUS[s].color }} />{STATUS[s].label}<span className="font-normal text-ink-3">{list.length}</span></span>
              {s !== "closed" && <button onClick={() => onNew({ status: s })} className="rounded p-1 text-ink-3 hover:bg-surface hover:text-ink" aria-label={`New task in ${STATUS[s].label}`}><Plus size={15} /></button>}
            </div>
            <div className="flex flex-col gap-2">
              {list.map((t) => {
                const p = proj(t.projectId);
                return (
                  <div key={t.id} role="button" tabIndex={0} draggable onDragStart={(e) => e.dataTransfer.setData("text/task", t.id)} onClick={() => open(t.id)}
                    onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(t.id); } }}
                    className="group relative cursor-pointer rounded-xl border border-line bg-surface p-3 text-left shadow-[0_1px_2px_rgb(0_0_0/0.04)] hover:border-line-strong focus-visible:outline-2 focus-visible:outline-brand">
                    <button onClick={(e) => { e.stopPropagation(); clone(t.id); }} title="Clone task" aria-label={`Clone ${t.title}`}
                      className="absolute right-2 top-2 hidden items-center gap-1 rounded-md border border-line bg-surface px-1.5 py-0.5 text-[11.5px] text-ink-2 shadow-sm hover:text-ink group-hover:inline-flex group-focus-within:inline-flex"><Copy size={12} />Clone</button>
                    {p && <span className="mb-1 flex items-center gap-1.5 text-[11.5px] text-ink-3"><span className="size-1.5 rounded-full" style={{ background: p.color }} />{p.name}</span>}
                    <p className="flex items-start gap-1.5 text-[14px] font-medium leading-snug">
                      <span className="min-w-0 flex-1">{t.title}</span>
                      {t.repeatUnit && <span title={repeatText(t)} className="mt-0.5 text-brand"><Repeat size={13} /><span className="sr-only">{repeatText(t)}</span></span>}
                    </p>
                    {t.lastNote && (
                      <p className="mt-2 flex gap-1.5 rounded-lg bg-amber-50 px-2 py-1.5 text-[12px] leading-snug text-amber-950 dark:bg-amber-400/10 dark:text-amber-100">
                        <StickyNote size={12} className="mt-0.5 shrink-0 text-amber-600" />
                        <span className="line-clamp-2 min-w-0">{t.lastNote}</span>
                        {(t.noteCount ?? 0) > 1 && <span className="ml-auto shrink-0 self-start font-semibold text-amber-700 tnum dark:text-amber-300">{t.noteCount}</span>}
                      </p>
                    )}
                    <div className="mt-2.5 flex items-center justify-between gap-2 text-[12px]">
                      <span className="flex items-center gap-2"><PriorityFlag p={t.priority} />{t.dueDate && <span className="text-ink-3"><Due t={t} /></span>}{(t.fileCount ?? 0) > 0 && <span className="inline-flex items-center gap-0.5 text-ink-3" title={`${t.fileCount} files`}><Paperclip size={12} />{t.fileCount}</span>}</span>
                      <Assignees ids={t.assigneeIds} member={member} max={2} />
                    </div>
                    {(t.runningFor.length > 0 || t.timeSec > 0 || t.assignedAt) && (
                      <div className="mt-2 flex items-center gap-2.5 text-[12px] text-ink-3">
                        <TimeTaken t={t} className="text-[12px]" />
                <button onClick={() => clone(t.id)} title="Clone task" aria-label={`Clone ${t.title}`} className="rounded p-1 text-ink-3 opacity-0 hover:bg-surface hover:text-ink focus:opacity-100 group-hover:opacity-100"><Copy size={14} /></button>
                <Running t={t} />{!t.runningFor.length && t.timeSec > 0 && <span title="Time worked"><Timer size={11} className="mr-1 inline" />{hm(t.timeSec)}</span>}
                        <TimeTaken t={t} className="ml-auto" />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function ListView({ tasks, member, proj, open, patch, clone }: Ctx) {
  const groups = Object.keys(STATUS).map((s) => ({ s, list: tasks.filter((t) => t.status === s) })).filter((g) => g.list.length);
  if (!groups.length) return <EmptyTasks />;
  return (
    <div className="flex flex-col gap-4">
      {groups.map(({ s, list }) => (
        <section key={s} className="overflow-hidden rounded-2xl border border-line bg-surface">
          <h2 className="flex items-center gap-2 border-b border-line bg-surface-2/60 px-4 py-2 text-[13px] font-semibold"><StatusPill status={s} /> <span className="font-normal text-ink-3">{list.length}</span></h2>
          <ul className="divide-y divide-line">
            {list.map((t) => (
              <li key={t.id} className="group flex items-center gap-3 px-4 py-2.5 hover:bg-surface-2/50">
                <input type="checkbox" aria-label={`Mark ${t.title} done`} className="size-4 accent-[var(--brand)]" checked={t.status === "done" || t.status === "closed"}
                  onChange={(e) => patch(t.id, { status: e.target.checked ? "done" : "todo" })} />
                <span className="flex min-w-0 flex-1 items-center gap-2">
                  <button onClick={() => open(t.id)} className="min-w-0 truncate text-left text-sm font-medium hover:underline">{t.title}</button>
                  {t.repeatUnit && <span title={repeatText(t)} className="shrink-0 text-brand"><Repeat size={14} /><span className="sr-only">{repeatText(t)}</span></span>}
                  {(t.fileCount ?? 0) > 0 && <span className="inline-flex shrink-0 items-center gap-0.5 text-[12px] text-ink-3" title={`${t.fileCount} files`}><Paperclip size={12} />{t.fileCount}</span>}
                  {(t.noteCount ?? 0) > 0 && <button onClick={() => open(t.id)} title={t.lastNote ?? ""} className="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[12px] font-medium text-amber-900 dark:bg-amber-400/15 dark:text-amber-200"><StickyNote size={12} />{t.noteCount} {t.noteCount === 1 ? "note" : "notes"}</button>}
                </span>
                <TimeTaken t={t} className="text-[12px]" />
                <button onClick={() => clone(t.id)} title="Clone task" aria-label={`Clone ${t.title}`} className="rounded p-1 text-ink-3 opacity-0 hover:bg-surface hover:text-ink focus:opacity-100 group-hover:opacity-100"><Copy size={14} /></button>
                <Running t={t} />
                <span className="hidden w-40 truncate text-[13px] text-ink-2 md:block">{proj(t.projectId)?.name ?? ""}</span>
                <span className="w-20"><PriorityFlag p={t.priority} /></span>
                <span className="w-28 text-[13px]"><Due t={t} /></span>
                <span className="w-20"><Assignees ids={t.assigneeIds} member={member} /></span>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

/** Tasks by due date — Day, Week or Month. Click a date to open that day; + adds a task due then. */
function MonthView({ tasks, open, onNew }: Ctx) {
  const [mode, setMode] = useState<"day" | "week" | "month">("month");
  const [cursor, setCursor] = useState(() => new Date());
  const key = (d: Date) => d.toLocaleDateString("en-CA");
  const addD = (d: Date, n: number) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
  const weekStart = (d: Date) => addD(d, -((d.getDay() + 6) % 7));
  const shift = (n: number) => setCursor((c) => (mode === "day" ? addD(c, n) : mode === "week" ? addD(c, 7 * n) : new Date(c.getFullYear(), c.getMonth() + n, 1)));
  const openDay = (d: Date) => { setCursor(d); setMode("day"); };
  const dueOn = (d: Date) => tasks.filter((t) => t.dueDate === key(d));
  const title = mode === "day" ? cursor.toLocaleDateString("en-AU", { weekday: "long", day: "numeric", month: "long", year: "numeric" })
    : mode === "week" ? `${weekStart(cursor).toLocaleDateString("en-AU", { day: "numeric", month: "short" })} – ${addD(weekStart(cursor), 6).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" })}`
    : cursor.toLocaleDateString("en-AU", { month: "long", year: "numeric" });
  const chip = (t: Task) => (
    <button key={t.id} onClick={(e) => { e.stopPropagation(); open(t.id); }} className="mb-1 block w-full truncate rounded px-1.5 py-0.5 text-left text-[12px]"
      style={t.status === "done" || t.status === "closed" ? { background: DONE_COLOR, color: "#fff" } : { background: `color-mix(in oklab, ${PRIORITY[t.priority]?.color ?? "#3B82F6"} 14%, var(--surface))` }}>
        {(t.status === "done" || t.status === "closed") && <Check size={11} className="mr-0.5 inline -translate-y-px" strokeWidth={3} />}{t.title}</button>
  );
  const addBtn = (d: Date) => (
    <button onClick={(e) => { e.stopPropagation(); onNew({ dueDate: key(d) }); }} aria-label={`New task due ${d.toLocaleDateString("en-AU", { day: "numeric", month: "long" })}`}
      className="rounded p-0.5 text-ink-3 opacity-0 hover:bg-surface hover:text-ink focus:opacity-100 group-hover:opacity-100"><Plus size={13} /></button>
  );
  return (
    <div className="overflow-hidden rounded-2xl border border-line bg-surface">
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-2.5">
        <div className="flex gap-1"><Button size="sm" variant="ghost" onClick={() => shift(-1)} aria-label={`Previous ${mode}`}><ChevronLeft size={16} /></Button><Button size="sm" onClick={() => setCursor(new Date())}>Today</Button><Button size="sm" variant="ghost" onClick={() => shift(1)} aria-label={`Next ${mode}`}><ChevronRight size={16} /></Button></div>
        <p className="font-semibold">{title}</p>
        <label><span className="sr-only">Go to date</span><Input type="date" value={key(cursor)} onChange={(e) => e.target.value && setCursor(new Date(e.target.value + "T09:00:00"))} className="!h-8 !w-40 text-[13px]" /></label>
        <span className="ml-auto flex items-center gap-3 text-[12.5px] text-ink-2">
          <span className="flex items-center gap-1.5"><span className="size-3 rounded-sm border border-line" style={{ background: "color-mix(in oklab, #3B82F6 14%, var(--surface))" }} />Open</span>
          <span className="flex items-center gap-1.5"><span className="grid size-3 place-items-center rounded-sm text-white" style={{ background: DONE_COLOR }}><Check size={9} strokeWidth={4} /></span>Completed</span>
        </span>
        <div className="flex rounded-lg border border-line p-0.5">
          {(["day", "week", "month"] as const).map((m) => <button key={m} onClick={() => setMode(m)} aria-pressed={mode === m} className={cx("rounded-md px-3 py-1 text-[13px] capitalize", mode === m ? "bg-surface-2 font-semibold" : "text-ink-2")}>{m}</button>)}
        </div>
      </div>
      {mode === "day" ? (
        <div className="p-4">
          <div className="mb-3 flex items-center justify-between"><p className="text-sm text-ink-2">{dueOn(cursor).length} task{dueOn(cursor).length === 1 ? "" : "s"} due</p><Button size="sm" icon={<Plus size={14} />} onClick={() => onNew({ dueDate: key(cursor) })}>New task due this day</Button></div>
          {dueOn(cursor).length ? (
            <ul className="divide-y divide-line rounded-xl border border-line">
              {dueOn(cursor).map((t) => (
                <li key={t.id}><button onClick={() => open(t.id)} className="flex w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-surface-2/60">
                  <StatusPill status={t.status} /><span className="min-w-0 flex-1 truncate text-sm font-medium">{t.title}</span><PriorityFlag p={t.priority} />
                </button></li>
              ))}
            </ul>
          ) : <p className="py-10 text-center text-sm text-ink-2">Nothing due on this day.</p>}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-7 border-b border-line text-center text-xs font-medium text-ink-3">{["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => <div key={d} className="py-1.5">{d}</div>)}</div>
          <div className="grid grid-cols-7">
            {(mode === "week" ? Array.from({ length: 7 }, (_, i) => addD(weekStart(cursor), i))
              : Array.from({ length: 42 }, (_, i) => addD(weekStart(new Date(cursor.getFullYear(), cursor.getMonth(), 1)), i))).map((d) => {
              const list = dueOn(d);
              const inMonth = mode === "week" || d.getMonth() === cursor.getMonth();
              const limit = mode === "week" ? 50 : 4;
              return (
                <div key={key(d)} onClick={() => openDay(d)} title="Open this day"
                  className={cx("group cursor-pointer border-b border-r border-line p-1.5 hover:bg-surface-2/60", mode === "week" ? "min-h-64" : "min-h-28", !inMonth && "bg-surface-2/50")}>
                  <div className="mb-1 flex items-center justify-between">{addBtn(d)}<span className={cx("rounded-full px-1.5 text-xs", key(d) === today() ? "bg-brand font-bold text-white" : inMonth ? "text-ink-2" : "text-ink-3")}>{d.getDate()}</span></div>
                  {list.slice(0, limit).map(chip)}
                  {list.length > limit && <p className="text-[11px] text-ink-3">+{list.length - limit} more</p>}
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}

function Gantt({ tasks, member, open }: Ctx) {
  const [from, setFrom] = useState(() => { const d = new Date(); d.setDate(d.getDate() - ((d.getDay() + 6) % 7) - 7); return d; });
  const DAYS = 35, W = 34;
  const days = Array.from({ length: DAYS }, (_, i) => { const d = new Date(from); d.setDate(from.getDate() + i); return d; });
  const idx = (iso: string) => Math.round((+new Date(iso + "T00:00:00") - +new Date(from.toLocaleDateString("en-CA") + "T00:00:00")) / 86400000);
  const rows = tasks.filter((t) => t.startDate || t.dueDate).sort((a, b) => (a.startDate ?? a.dueDate!).localeCompare(b.startDate ?? b.dueDate!));
  const move = (n: number) => setFrom((f) => { const d = new Date(f); d.setDate(d.getDate() + n); return d; });
  return (
    <div className="overflow-hidden rounded-2xl border border-line bg-surface">
      <div className="flex items-center justify-between border-b border-line px-4 py-2.5">
        <p className="text-sm text-ink-2">{days[0].toLocaleDateString("en-AU", { day: "numeric", month: "short" })} – {days[DAYS - 1].toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" })}</p>
        <div className="flex gap-1"><Button size="sm" variant="ghost" onClick={() => move(-7)} aria-label="Earlier"><ChevronLeft size={16} /></Button><Button size="sm" variant="ghost" onClick={() => move(7)} aria-label="Later"><ChevronRight size={16} /></Button></div>
      </div>
      <div className="relative overflow-x-auto">
        <div style={{ minWidth: 260 + DAYS * W }}>
          <div className="flex border-b border-line text-[11px] text-ink-3">
            <div className="w-[260px] shrink-0 px-4 py-1.5 font-medium">Task</div>
            {days.map((d) => (
              <div key={+d} style={{ width: W }} className={cx("shrink-0 py-1.5 text-center", d.toLocaleDateString("en-CA") === today() && "font-bold text-brand", [0, 6].includes(d.getDay()) && "bg-surface-2/60")}>
                {d.getDate() === 1 || d === days[0] ? d.toLocaleDateString("en-AU", { month: "short" }) + " " : ""}{d.getDate()}
              </div>
            ))}
          </div>
          {rows.map((t) => {
            const s = Math.max(0, idx(t.startDate ?? t.dueDate!)), e = Math.min(DAYS - 1, idx(t.dueDate ?? t.startDate!));
            const visible = e >= 0 && s < DAYS && e >= s;
            const color = STATUS[t.status]?.color ?? "#3B82F6";
            return (
              <div key={t.id} className="relative flex h-10 items-center border-b border-line">
                <button onClick={() => open(t.id)} className="flex w-[260px] shrink-0 items-center gap-2 truncate px-4 text-left text-[13px] hover:underline">
                  <Assignees ids={t.assigneeIds} member={member} max={1} /><span className="truncate">{t.title}</span>
                </button>
                {visible && (
                  <button onClick={() => open(t.id)} title={`${t.title}: ${fmtDay(t.startDate)} → ${fmtDay(t.dueDate)}`}
                    className="absolute h-6 rounded-md px-2 text-left text-[11.5px] font-medium text-white shadow-sm"
                    style={{ left: 260 + s * W + 2, width: (e - s + 1) * W - 4, background: color }}>
                    <span className="block truncate">{t.title}</span>
                  </button>
                )}
              </div>
            );
          })}
          {!rows.length && <p className="px-4 py-12 text-center text-sm text-ink-2">Give tasks a start or due date to see them here.</p>}
        </div>
      </div>
    </div>
  );
}

function TableView({ tasks, member, proj, open }: Ctx) {
  const ws = useWorkspace();
  const [sort, setSort] = useState<{ k: string; dir: 1 | -1 }>({ k: "dueDate", dir: 1 });
  const val = (t: Task, k: string): string | number => {
    if (k === "assignees") return t.assigneeIds.map((id) => member(id)?.name ?? "").join(", ");
    if (k === "priority") return Object.keys(PRIORITY).indexOf(t.priority);
    if (k === "status") return Object.keys(STATUS).indexOf(t.status);
    if (k === "timeSec") return t.timeSec;
    return ((t as Record<string, unknown>)[k] as string) ?? "￿";
  };
  const rows = [...tasks].sort((a, b) => { const x = val(a, sort.k), y = val(b, sort.k); return (x < y ? -1 : x > y ? 1 : 0) * sort.dir; });
  const th = (k: string, label: string) => (
    <th className="px-3 py-3"><button onClick={() => setSort((s) => ({ k, dir: s.k === k ? (s.dir === 1 ? -1 : 1) : 1 }))} className="inline-flex items-center gap-1 hover:text-ink">
      {label}<span className="text-[10px]">{sort.k === k ? (sort.dir === 1 ? "▲" : "▼") : "↕"}</span></button></th>
  );
  const type = (id: string | null) => ws.masters.find((m) => m.id === id)?.name;
  if (!rows.length) return <EmptyTasks />;
  return (
    <div className="overflow-hidden rounded-2xl border border-line bg-surface">
      <div className="relative overflow-x-auto">
        <table className="w-full min-w-[1080px] text-left text-sm">
          <thead className="bg-surface-2/70 text-[13px] font-semibold text-ink-2">
            <tr>{th("title", "Name")}<th className="px-3">Project</th><th className="px-3">Type</th>{th("assignees", "Assignees")}{th("status", "Status")}{th("priority", "Priority")}{th("startDate", "Start date")}{th("dueDate", "Due date")}{th("timeSec", "Time worked")}<th className="px-3">Time taken</th></tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.map((t) => (
              <tr key={t.id} onClick={() => open(t.id)} className="cursor-pointer hover:bg-surface-2/50">
                <td className="px-3 py-3.5 font-medium">
                  <span className="flex items-center gap-1.5">{t.title}{t.repeatUnit && <Repeat size={13} className="text-brand" aria-label={repeatText(t)} />}{(t.noteCount ?? 0) > 0 && <span className="inline-flex items-center gap-0.5 text-[12px] font-normal text-amber-700 dark:text-amber-300"><StickyNote size={12} />{t.noteCount}</span>}</span>
                </td>
                <td className="px-3 text-ink-2">{proj(t.projectId)?.name ?? "—"}</td>
                <td className="px-3 text-ink-2">{type(t.typeId) ?? "—"}</td>
                <td className="px-3">{t.assigneeIds.map((id) => member(id)?.name).filter(Boolean).join(", ") || "—"}</td>
                <td className="px-3"><StatusPill status={t.status} /></td>
                <td className="px-3"><PriorityFlag p={t.priority} /></td>
                <td className="px-3 whitespace-nowrap">{fmtDay(t.startDate)}</td>
                <td className="px-3 whitespace-nowrap"><Due t={t} /></td>
                <td className="px-3 font-semibold tnum">{t.runningFor.length ? <Running t={t} /> : hm(t.timeSec)}</td>
                <td className="px-3 text-[13px]"><TimeTaken t={t} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

const EmptyTasks = () => <p className="rounded-2xl border border-dashed border-line py-16 text-center text-sm text-ink-2">No tasks here. Create one with New task.</p>;

/** Assignees: a dropdown with a checkbox for each person; pick as many as you like. */
function AssigneePicker({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const ws = useWorkspace();
  const people = ws.team;
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); setOpen(false); } };
    document.addEventListener("mousedown", close); document.addEventListener("keydown", esc, true);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", esc, true); };
  }, [open]);
  const chosen = people.filter((m) => value.includes(m.id));
  const shown = people.filter((m) => m.name.toLowerCase().includes(q.trim().toLowerCase()));
  const toggle = (id: string) => onChange(value.includes(id) ? value.filter((x) => x !== id) : [...value, id]);
  return (
    <div className="relative" ref={box}>
      <button type="button" onClick={() => setOpen((o) => !o)} aria-haspopup="listbox" aria-expanded={open}
        className="flex min-h-10 w-full items-center gap-2 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-left text-sm hover:border-line-strong focus:border-brand focus:outline-none focus:ring-3 focus:ring-brand/15">
        {chosen.length === 0 ? <span className="flex-1 text-ink-3">Choose people</span> : (
          <span className="flex min-w-0 flex-1 flex-wrap items-center gap-1">
            {chosen.map((m) => <span key={m.id} className="inline-flex items-center gap-1 rounded-full bg-brand-soft py-0.5 pl-0.5 pr-2 text-[12.5px] text-brand-ink"><Avatar name={m.name} color={m.color} size={18} />{m.name}</span>)}
          </span>
        )}
        <span className="shrink-0 text-[12px] text-ink-3">{chosen.length > 1 ? `${chosen.length} people` : ""}</span>
        <ChevronDown size={15} className="shrink-0 text-ink-3" />
      </button>
      {open && (
        <div className="anim-pop absolute left-0 right-0 z-30 mt-1 overflow-hidden rounded-xl border border-line bg-surface shadow-pop">
          <div className="border-b border-line p-2"><Input autoFocus placeholder="Search people" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search people" /></div>
          <ul role="listbox" aria-multiselectable="true" className="max-h-64 overflow-y-auto py-1">
            {shown.map((m) => {
              const on = value.includes(m.id);
              return (
                <li key={m.id}>
                  <label className="flex cursor-pointer items-center gap-2.5 px-3 py-1.5 hover:bg-surface-2">
                    <input type="checkbox" className="size-4 accent-[var(--brand)]" checked={on} onChange={() => toggle(m.id)} />
                    <Avatar name={m.name} color={m.color} size={24} />
                    <span className="min-w-0 flex-1 truncate text-sm">{m.name}{m.id === ws.me.id && <span className="text-ink-3"> (you)</span>}</span>
                    {!m.canLogin && <span className="text-[11px] text-ink-3">no sign-in</span>}
                  </label>
                </li>
              );
            })}
            {!shown.length && <li className="px-3 py-3 text-center text-sm text-ink-3">No one matches.</li>}
          </ul>
          <div className="flex items-center justify-between border-t border-line px-3 py-2 text-[12.5px]">
            <button type="button" onClick={() => onChange([])} className="text-ink-2 hover:text-ink">Clear</button>
            <span className="text-ink-3">{value.length} selected</span>
            <Button size="sm" variant="primary" onClick={() => setOpen(false)} icon={<Check size={13} />}>Done</Button>
          </div>
        </div>
      )}
    </div>
  );
}

function TaskFields({ f, set, projects }: { f: Partial<Task>; set: (k: keyof Task, v: unknown) => void; projects: Project[] }) {
  const ws = useWorkspace();
  const types = ws.masters.filter((m) => m.kind === "task_type" && m.active);
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <div><Label>Status</Label><Select value={f.status ?? "todo"} onChange={(e) => set("status", e.target.value)}>{Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</Select></div>
      <div><Label>Priority</Label><Select value={f.priority ?? "normal"} onChange={(e) => set("priority", e.target.value)}>{Object.entries(PRIORITY).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</Select></div>
      <div><Label>Project</Label><Select value={f.projectId ?? ""} onChange={(e) => set("projectId", e.target.value || null)}><option value="">No project</option>{projects.filter((p) => !p.archived || p.id === f.projectId).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></div>
      <div><Label>Type</Label><Select value={f.typeId ?? ""} onChange={(e) => set("typeId", e.target.value || null)}><option value="">—</option>{types.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</Select></div>
      <div><Label>Start date</Label><Input type="date" value={f.startDate ?? ""} onChange={(e) => set("startDate", e.target.value || null)} /></div>
      <div><Label>Due date</Label><Input type="date" value={f.dueDate ?? ""} onChange={(e) => set("dueDate", e.target.value || null)} /></div>
      <div className="sm:col-span-2"><Label>Assignees</Label><AssigneePicker value={f.assigneeIds ?? []} onChange={(v) => set("assigneeIds", v)} /></div>
    </div>
  );
}

/** "Repeat this task" checkbox, then how often and until when. */
function RepeatFields({ f, set, live }: { f: Partial<Task>; set: (b: Partial<Task>) => void; live?: boolean }) {
  const on = !!f.repeatUnit;
  const [every, setEvery] = useState(String(f.repeatEvery ?? 1));
  useEffect(() => setEvery(String(f.repeatEvery ?? 1)), [f.repeatEvery]);
  const commit = () => { const n = Math.min(365, Math.max(1, Math.round(Number(every)) || 1)); setEvery(String(n)); if (n !== f.repeatEvery) set({ repeatEvery: n }); };
  return (
    <div className={cx("rounded-xl border px-3 py-2.5", on ? "border-brand/40 bg-brand-softer" : "border-line")}>
      <label className="flex cursor-pointer items-center gap-2.5 text-sm font-medium">
        <input type="checkbox" className="size-4 accent-[var(--brand)]" checked={on}
          onChange={(e) => set(e.target.checked ? { repeatUnit: "week", repeatEvery: f.repeatEvery ?? 1 } : { repeatUnit: null })} />
        <Repeat size={15} className={on ? "text-brand" : "text-ink-3"} /> Repeat this task
        {on && <span className="ml-auto text-[12.5px] font-normal text-ink-2">{repeatText({ repeatUnit: f.repeatUnit ?? null, repeatEvery: f.repeatEvery ?? 1 })}</span>}
      </label>
      {on && (
        <div className="mt-2.5 flex flex-wrap items-end gap-3 pl-6">
          <div className="flex items-end gap-2">
            <div className="w-20"><Label>Every</Label>
              <Input type="number" min={1} max={365} value={every} onChange={(e) => setEvery(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === "Enter" && commit()} aria-label="Repeat every" /></div>
            <div className="w-36"><Select value={f.repeatUnit ?? "week"} onChange={(e) => set({ repeatUnit: e.target.value })} aria-label="Repeat unit">
              {Object.entries(REPEAT_LABEL).map(([k, [one, many]]) => <option key={k} value={k}>{Number(every) === 1 ? one : many}</option>)}
            </Select></div>
          </div>
          <div className="w-44"><Label hint="optional">Until</Label>
            <Input type="date" value={f.repeatUntil ?? ""} onChange={(e) => set({ repeatUntil: e.target.value || null })} /></div>
          <p className="basis-full text-[12px] text-ink-3">
            When it&apos;s marked done or closed, the next one is created for the same people with its dates moved forward{f.dueDate || f.startDate ? "" : " (from the day it's finished, since it has no date)"}.{live ? "" : " Notes stay with each task."}
          </p>
        </div>
      )}
    </div>
  );
}

function NewTask({ draft, projects, onClose, onCreated }: { draft: Partial<Task>; projects: Project[]; onClose: () => void; onCreated: (t: Task) => void }) {
  const ws = useWorkspace();
  const [f, setF] = useState<Partial<Task>>({ status: "todo", priority: "normal", ...draft });
  const [busy, setBusy] = useState(false);
  const [files, setFiles] = useState<File[]>([]);
  const pick = useRef<HTMLInputElement>(null);
  const toast = useToast();
  const set = (k: keyof Task, v: unknown) => setF((x) => ({ ...x, [k]: v }));
  const save = async () => {
    setBusy(true);
    try {
      const t = await api<Task>("/api/tasks", { method: "POST", json: f });
      if (files.length) {
        const fd = new FormData(); files.forEach((x) => fd.append("file", x));
        const res = await fetch(`/api/tasks/${t.id}/files`, { method: "POST", body: fd });
        if (!res.ok) toast(`Task created, but the files didn't attach: ${(await res.json()).error ?? "try again in the task"}`, "error");
      }
      onCreated(t); toast("Task created");
    } catch (e) { toast((e as Error).message, "error"); }
    setBusy(false);
  };
  const addFiles = (list: FileList | null) => {
    const next = [...files, ...Array.from(list ?? [])];
    const big = next.find((x) => x.size > 10 * 1024 * 1024);
    if (big) { toast(`${big.name} is over 10 MB.`, "error"); return; }
    setFiles(next.slice(0, 10));
  };
  return (
    <Modal open onClose={onClose} title="New task" width={600}
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" disabled={!f.title?.trim() || busy} onClick={save}>Create task</Button></>}>
      <form className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); save(); }}>
        <Input autoFocus placeholder="What needs doing?" value={f.title ?? ""} onChange={(e) => set("title", e.target.value)} className="h-11 text-[15px]" />
        {(ws.me.perms.task_notes ?? 0) >= 2 && (
          <textarea placeholder="Pinned notes for the team: what to do, links, anything they should know (optional)" value={f.description ?? ""} onChange={(e) => set("description", e.target.value)} rows={3} aria-label="Pinned notes"
            className="w-full rounded-lg border border-amber-300/70 bg-amber-50/60 px-3 py-2 text-sm outline-none placeholder:text-amber-900/50 focus:border-amber-400 focus:ring-3 focus:ring-amber-300/30 dark:border-amber-400/30 dark:bg-amber-400/5 dark:placeholder:text-amber-100/40" />
        )}
        <TaskFields f={f} set={set} projects={projects} />
        <RepeatFields f={f} set={(b) => setF((x) => ({ ...x, ...b }))} />
        <div className="rounded-xl border border-line px-3 py-2.5">
          <div className="flex items-center gap-2 text-sm font-medium">
            <Paperclip size={15} className="text-ink-3" /> Files
            <button type="button" onClick={() => pick.current?.click()} className="ml-auto inline-flex items-center gap-1 text-[13px] font-medium text-brand hover:underline">
              <Plus size={14} />{files.length ? "Add another file" : "Attach a file"}
            </button>
            <input ref={pick} type="file" multiple hidden onChange={(e) => { addFiles(e.target.files); e.target.value = ""; }} />
          </div>
          {files.length > 0 && (
            <ul className="mt-2 flex flex-col gap-1">
              {files.map((x, i) => (
                <li key={i} className="flex items-center gap-2 rounded-lg bg-surface-2 px-2.5 py-1 text-[13px]">
                  <FileText size={13} className="text-ink-3" /><span className="min-w-0 flex-1 truncate">{x.name}</span><span className="text-ink-3">{fileSize(x.size)}</span>
                  <button type="button" onClick={() => setFiles(files.filter((_, j) => j !== i))} aria-label={`Remove ${x.name}`} className="rounded p-0.5 text-ink-3 hover:text-ink"><X size={13} /></button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <button hidden />
      </form>
    </Modal>
  );
}

type PanelTab = "notes" | "details" | "time";

function TaskPanel({ id, projects, onClose, onChanged }: { id: string; projects: Project[]; onClose: () => void; onChanged: () => void }) {
  const ws = useWorkspace();
  const toast = useToast();
  const [t, setT] = useState<Detail | null>(null);
  const [tab, setTab] = useState<PanelTab>("notes");
  const [note, setNote] = useState("");
  const [brief, setBrief] = useState<string | null>(null);   // editing the pinned notes
  const [saving, setSaving] = useState(false);
  const myRun = t?.entries.find((e) => !e.endedAt && e.memberId === ws.me.id);
  const elsewhere = t?.myTimer && t.myTimer.taskId !== t.id ? t.myTimer : null;
  const canManage = (ws.me.perms.tasks ?? 0) >= 2;
  const fileInput = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  useTick(!!t?.entries.some((e) => !e.endedAt) || !!elsewhere);

  useEffect(() => {
    let live = true;
    api<Detail>(`/api/tasks/${id}?open=1`).then((d) => { if (live) { setT(d); onChanged(); window.dispatchEvent(new Event("zentra:refresh-counts")); } }).catch((e) => { toast(e.message, "error"); onClose(); });
    return () => { live = false; };
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  const patch = async (b: Record<string, unknown>) => {
    try {
      const next = await api<Detail>(`/api/tasks/${id}`, { method: "PATCH", json: b });
      if (b.status && ["done", "closed"].includes(String(b.status)) && t?.repeatUnit) toast(`Done. The next “${t.title}” has been created.`);
      setT(next); onChanged();
    } catch (e) { toast((e as Error).message, "error"); }
  };
  const timer = async (action: "start" | "stop") => {
    try { setT(await api<Detail>(`/api/tasks/${id}/timer`, { method: "POST", json: { action } })); onChanged(); window.dispatchEvent(new Event("zentra:refresh-counts")); }
    catch (e) { toast((e as Error).message, "error"); }
  };
  const duplicate = async () => {
    try { const c = await api<Task>(`/api/tasks/${id}`, { method: "POST", json: { action: "duplicate" } }); toast("Cloned — edit it here"); onChanged(); window.location.assign(`/tasks?${new URLSearchParams({ ...Object.fromEntries(new URLSearchParams(window.location.search)), task: c.id })}`); }
    catch (e) { toast((e as Error).message, "error"); }
  };
  const attach = async (list: FileList | null) => {
    if (!list?.length) return;
    const big = [...list].find((f) => f.size > 10 * 1024 * 1024);
    if (big) { toast(`${big.name} is over 10 MB.`, "error"); return; }
    setUploading(true);
    try {
      const fd = new FormData(); [...list].forEach((f) => fd.append("file", f));
      const res = await fetch(`/api/tasks/${id}/files`, { method: "POST", body: fd });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error ?? "Couldn't attach the file.");
      setT((x) => x && { ...x, files: [...j, ...x.files] }); onChanged();
      toast(j.length === 1 ? `Attached ${j[0].name}` : `Attached ${j.length} files`);
    } catch (e) { toast((e as Error).message, "error"); }
    finally { setUploading(false); if (fileInput.current) fileInput.current.value = ""; }
  };
  const removeFile = async (f: TaskFile) => {
    if (!confirm(`Remove ${f.name} from this task?`)) return;
    try { await api(`/api/tasks/${id}/files?file=${f.id}`, { method: "DELETE" }); setT((x) => x && { ...x, files: x.files.filter((y) => y.id !== f.id) }); onChanged(); }
    catch (e) { toast((e as Error).message, "error"); }
  };
  const addNote = async (draft = false) => {
    if (!note.trim() || saving) return;
    setSaving(true);
    try { const c = await api<Detail["comments"][number]>(`/api/tasks/${id}/comments`, { method: "POST", json: { body: note, draft } }); setT((x) => x && { ...x, comments: [c, ...x.comments] }); setNote(""); onChanged(); }
    catch (e) { toast((e as Error).message, "error"); }
    finally { setSaving(false); }
  };
  const delNote = async (cid: string) => {
    if (!confirm("Delete this note?")) return;
    try { await api(`/api/tasks/${id}/comments?note=${cid}`, { method: "DELETE" }); setT((x) => x && { ...x, comments: x.comments.filter((c) => c.id !== cid) }); onChanged(); }
    catch (e) { toast((e as Error).message, "error"); }
  };
  const [editing, setEditing] = useState<{ id: string; body: string } | null>(null);
  const saveEdit = async () => {
    if (!editing) return;
    try {
      const c = await api<Detail["comments"][number]>(`/api/tasks/${id}/comments?note=${editing.id}`, { method: "PATCH", json: { body: editing.body } });
      setT((x) => x && { ...x, comments: x.comments.map((y) => (y.id === c.id ? { ...y, ...c } : y)) }); setEditing(null); onChanged();
    } catch (e) { toast((e as Error).message, "error"); }
  };
  const publishNote = async (cid: string) => {
    try {
      const c = await api<Detail["comments"][number]>(`/api/tasks/${id}/comments?note=${cid}`, { method: "PATCH", json: { publish: true } });
      setT((x) => x && { ...x, comments: x.comments.map((y) => (y.id === c.id ? { ...y, ...c } : y)) }); toast("Note published"); onChanged();
    } catch (e) { toast((e as Error).message, "error"); }
  };
  const pinNote = async (cid: string) => {
    try {
      const r = await api<{ description: string }>(`/api/tasks/${id}/comments?note=${cid}`, { method: "PATCH", json: { pin: true } });
      setT((x) => x && { ...x, description: r.description }); toast("Added to pinned notes"); onChanged();
    } catch (e) { toast((e as Error).message, "error"); }
  };
  const saveBrief = async () => { if (brief !== null && brief !== (t?.description ?? "")) await patch({ description: brief }); setBrief(null); };
  const del = async () => {
    if (!confirm("Delete this task and its time records?")) return;
    try { await api(`/api/tasks/${id}`, { method: "DELETE" }); onChanged(); onClose(); } catch (e) { toast((e as Error).message, "error"); }
  };
  const total = t ? t.entries.reduce((a, e) => a + Math.max(0, ((e.endedAt ? +new Date(e.endedAt) : Date.now()) - +new Date(e.startedAt)) / 1000), 0) : 0;
  const member = (mid: string | null) => ws.team.find((m) => m.id === mid);
  const notes = t?.comments.filter((c) => !c.isDraft).length ?? 0;
  const when = (iso: string) => new Date(iso).toLocaleString("en-AU", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

  const TABS: { key: PanelTab; label: string; icon: typeof StickyNote; count?: number }[] = [
    { key: "notes", label: "Notes & files", icon: StickyNote, count: notes + (t?.files.length ?? 0) },
    { key: "details", label: "Details", icon: SlidersHorizontal },
    { key: "time", label: "Time log", icon: Timer, count: t?.entries.length },
  ];

  return (
    <div className="fixed inset-0 z-[60] flex justify-end bg-[rgb(10_14_22/0.35)] anim-fade" onMouseDown={onClose}>
      <aside className="anim-pop flex h-full w-full max-w-[640px] flex-col bg-surface shadow-drawer" onMouseDown={(e) => e.stopPropagation()} aria-label="Task">
        {!t ? <p className="p-8 text-sm text-ink-2">Loading…</p> : (
          <>
            <header className="border-b border-line px-5 pt-4">
              <div className="flex items-start gap-3">
                <div className="min-w-0 flex-1">
                  <input aria-label="Task name" defaultValue={t.title} onBlur={(e) => e.target.value.trim() && e.target.value !== t.title && patch({ title: e.target.value })}
                    className="w-full bg-transparent text-[19px] font-semibold outline-none" />
                  <div className="mt-1.5 flex flex-wrap items-center gap-2">
                    <StatusPill status={t.status} /><PriorityFlag p={t.priority} />
                    {t.dueDate && <span className="inline-flex items-center gap-1 text-[13px] text-ink-2"><CalIcon size={13} /><Due t={t} /></span>}
                    {t.repeatUnit && <span className="inline-flex items-center gap-1 rounded-full bg-brand-soft px-2 py-0.5 text-[12px] font-medium text-brand-ink"><Repeat size={12} />{repeatText(t)}</span>}
                    <button onClick={() => setTab("notes")}
                      className={cx("inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[12.5px] font-semibold", notes ? "bg-amber-100 text-amber-900 dark:bg-amber-400/15 dark:text-amber-200" : "bg-surface-2 text-ink-2")}>
                      <StickyNote size={13} />{notes ? `${notes} ${notes === 1 ? "note" : "notes"}` : t.description?.trim() ? "Pinned notes" : "Add a note"}
                    </button>
                  </div>
                </div>
                <button onClick={onClose} className="rounded-lg p-1.5 text-ink-2 hover:bg-surface-2" aria-label="Close panel"><X size={18} /></button>
              </div>

              <div className={cx("mt-3 flex flex-wrap items-center gap-3 rounded-xl p-2.5", myRun ? "bg-emerald-500/10 ring-1 ring-emerald-500/40" : "bg-surface-2")}>
                <Timer size={17} className={myRun ? "text-emerald-600" : "text-ink-3"} />
                <div className="min-w-0 flex-1">
                  <p className="text-[12px] text-ink-2">{myRun ? "Your timer is running" : t.entries.some((e) => !e.endedAt) ? "Someone is working on this" : "Time tracked"}</p>
                  <p className="text-[18px] font-semibold leading-tight tnum">{hms(Math.floor(total))}</p>
                </div>
                {t.assignedAt && (
                  <div className="border-l border-line pl-3">
                    <p className="text-[12px] text-ink-2">{t.completedAt ? "Time taken" : "Open since assigned"}</p>
                    <p className="text-[18px] font-semibold leading-tight"><TimeTaken t={t} className="text-[18px] !text-ink" /></p>
                  </div>
                )}
                {!["done", "closed"].includes(t.status) && (myRun
                  ? <Button size="sm" icon={<Pause size={14} />} onClick={() => timer("stop")}>Pause</Button>
                  : <Button size="sm" icon={<Play size={14} />} onClick={() => timer("start")}>{elsewhere ? "Switch to this task" : "Start"}</Button>)}
                {t.status !== "closed"
                  ? <Button size="sm" variant="primary" onClick={() => patch({ status: "closed" })}>Close task</Button>
                  : <Button size="sm" onClick={() => patch({ status: "todo" })}>Reopen</Button>}
              </div>

              {elsewhere && (
                <p className="mt-2 flex items-center gap-2 rounded-lg bg-emerald-500/10 px-3 py-1.5 text-[12.5px] text-emerald-900 dark:text-emerald-200">
                  <Timer size={13} className="shrink-0" />
                  <span className="min-w-0 flex-1 truncate">Your clock is still running on <strong className="font-semibold">“{elsewhere.title}”</strong> · {hms(Math.max(0, Math.floor((Date.now() - +new Date(elsewhere.startedAt)) / 1000)))}</span>
                </p>
              )}

              <div role="tablist" aria-label="Task sections" className="mt-2 flex gap-1">
                {TABS.map(({ key, label, icon: Icon, count }) => (
                  <button key={key} role="tab" aria-selected={tab === key} onClick={() => setTab(key)}
                    className={cx("-mb-px flex items-center gap-1.5 border-b-2 px-3 py-2.5 text-[14px] font-medium",
                      tab === key ? (key === "notes" ? "border-amber-500 text-ink" : "border-ink text-ink") : "border-transparent text-ink-2 hover:text-ink")}>
                    <Icon size={15} className={key === "notes" ? "text-amber-600" : undefined} />{label}
                    {count ? <span className={cx("rounded-full px-1.5 text-[11px] font-semibold tnum", key === "notes" ? "bg-amber-100 text-amber-900 dark:bg-amber-400/15 dark:text-amber-200" : "bg-surface-2 text-ink-2")}>{count}</span> : null}
                  </button>
                ))}
              </div>
            </header>

            <div className="flex-1 overflow-y-auto px-5 py-4">
              {tab === "notes" && t.notesHidden && (
                <p className="mb-4 flex items-start gap-2 rounded-xl border border-line bg-surface-2 px-3.5 py-3 text-[13.5px] text-ink-2">
                  <Lock size={15} className="mt-0.5 shrink-0" />Notes on this task were closed 24 hours after it was completed. The owner, or someone with Task notes access, can still read them.
                </p>
              )}
              {tab === "notes" && (
                <div className="flex flex-col gap-4">
                  {/* Pinned notes: the brief everyone sees first. */}
                  <section className="rounded-xl border border-amber-300/70 bg-amber-50 p-3.5 dark:border-amber-400/30 dark:bg-amber-400/[0.07]">
                    <div className="mb-1.5 flex items-center gap-2">
                      <NotebookPen size={15} className="text-amber-700 dark:text-amber-300" />
                      <h3 className="text-[13px] font-semibold text-amber-950 dark:text-amber-100">Pinned notes</h3>
                      {brief === null && t.canManageNotes && <button onClick={() => setBrief(t.description ?? "")} className="ml-auto text-[12.5px] font-medium text-amber-800 hover:underline dark:text-amber-200">{t.description?.trim() ? "Edit" : "Add"}</button>}
                    </div>
                    {brief === null ? (
                      t.description?.trim()
                        ? <p className="whitespace-pre-wrap text-[14.5px] leading-relaxed text-amber-950 dark:text-amber-50">{t.description}</p>
                        : <p className="text-[13px] text-amber-900/70 dark:text-amber-100/60">{t.canManageNotes ? "What should whoever picks this up know? Pinned notes stay at the top." : "No pinned notes. The owner (or someone with Task notes access) pins the important ones here."}</p>
                    ) : (
                      <>
                        <textarea autoFocus value={brief} onChange={(e) => setBrief(e.target.value)} rows={5} aria-label="Pinned notes"
                          className="w-full rounded-lg border border-amber-300 bg-white/80 px-3 py-2 text-[14px] outline-none focus:ring-3 focus:ring-amber-300/40 dark:border-amber-400/30 dark:bg-surface" />
                        <div className="mt-2 flex justify-end gap-2"><Button size="sm" onClick={() => setBrief(null)}>Cancel</Button><Button size="sm" variant="primary" onClick={saveBrief}>Save</Button></div>
                      </>
                    )}
                  </section>

                  <section className="rounded-xl border border-line">
                    <div className="flex items-center gap-2 px-3 py-2">
                      <Paperclip size={15} className="text-ink-3" />
                      <h3 className="text-[13px] font-semibold">Files{t.files.length ? ` · ${t.files.length}` : ""}</h3>
                      <button onClick={() => fileInput.current?.click()} disabled={uploading}
                        className="ml-auto inline-flex items-center gap-1 text-[13px] font-medium text-brand hover:underline disabled:opacity-60">
                        <Plus size={14} />{uploading ? "Attaching…" : t.files.length ? "Add another file" : "Attach a file"}
                      </button>
                      <input ref={fileInput} type="file" multiple hidden onChange={(e) => attach(e.target.files)} />
                    </div>
                    {t.files.length > 0 && (
                      <ul className="divide-y divide-line border-t border-line">
                        {t.files.map((f) => {
                          const url = `/api/tasks/${t.id}/files/${f.id}`;
                          const viewable = /^(image\/(png|jpeg|gif|webp)|application\/pdf)$/.test(f.mime ?? "");
                          return (
                            <li key={f.id} className="flex items-center gap-2.5 px-3 py-2">
                              <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-brand-soft text-brand-ink"><FileText size={15} /></span>
                              <span className="min-w-0 flex-1">
                                <a href={viewable ? `${url}?view=1` : url} target={viewable ? "_blank" : undefined} rel="noopener noreferrer" className="block truncate text-[13.5px] font-medium hover:underline">{f.name}</a>
                                <span className="block text-[11.5px] text-ink-3">{fileSize(f.size)} · {member(f.uploadedBy)?.name ?? "Someone"} · {when(f.createdAt)}</span>
                              </span>
                              <a href={url} className="rounded p-1.5 text-ink-3 hover:bg-surface-2 hover:text-ink" aria-label={`Download ${f.name}`}><Download size={14} /></a>
                              {(f.uploadedBy === ws.me.id || canManage) && <button onClick={() => removeFile(f)} className="rounded p-1.5 text-ink-3 hover:bg-surface-2 hover:text-danger" aria-label={`Remove ${f.name}`}><Trash2 size={14} /></button>}
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </section>

                  <form onSubmit={(e) => { e.preventDefault(); addNote(); }} className="rounded-xl border border-line p-2 focus-within:border-brand focus-within:ring-3 focus-within:ring-brand/15">
                    <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} aria-label="New note"
                      onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); addNote(); } }}
                      placeholder="Add a note — progress, a call outcome, what's blocking you…" className="w-full resize-y bg-transparent px-1.5 py-1 text-[14px] outline-none" />
                    <div className="flex items-center justify-between gap-2 px-1">
                      <span className="text-[11.5px] text-ink-3">Everyone on this task is notified. Ctrl + Enter to add. A draft is visible only to you.</span>
          <div className="flex items-center gap-2">
            <Button size="sm" type="button" disabled={!note.trim() || saving} onClick={() => addNote(true)}>Save as draft</Button>
            <Button size="sm" variant="primary" disabled={!note.trim() || saving}>Add note</Button>
          </div>
                    </div>
                  </form>

                  {t.comments.length === 0 ? <p className="py-4 text-center text-[13px] text-ink-3">No notes yet.</p> : (
                    <ol className="relative flex flex-col gap-3 border-l-2 border-amber-200 pl-4 dark:border-amber-400/25">
                      {t.comments.map((c) => (
                        <li key={c.id} className="relative">
                          <span className="absolute -left-[23px] top-3 size-3 rounded-full bg-amber-400 ring-4 ring-surface" />
                          <div className="rounded-xl border border-line bg-surface px-3.5 py-2.5 shadow-[0_1px_2px_rgb(0_0_0/0.04)]">
                            <div className="mb-1 flex items-center gap-2">
                              <Avatar name={c.author} color={member(c.memberId)?.color} size={22} />
                              <p className="min-w-0 flex-1 truncate text-[12.5px] text-ink-2"><strong className="font-semibold text-ink">{c.author}</strong> · {when(c.createdAt)}{c.isDraft && <span className="ml-1.5 rounded bg-amber-100 px-1.5 py-0.5 text-[10.5px] font-semibold uppercase tracking-wide text-amber-800 dark:bg-amber-400/15 dark:text-amber-200">Draft</span>}</p>
                  {c.isDraft && <button onClick={() => publishNote(c.id)} className="rounded bg-brand px-2 py-0.5 text-[11.5px] font-medium text-white hover:opacity-90">Publish</button>}
                              {(c.memberId === ws.me.id || t.canManageNotes) && editing?.id !== c.id && <button onClick={() => setEditing({ id: c.id, body: c.body })} className="rounded p-1 text-ink-3 hover:bg-surface-2 hover:text-ink" aria-label="Edit note" title="Edit"><Pencil size={13} /></button>}
                              {t.canManageNotes && !c.isDraft && <button onClick={() => pinNote(c.id)} className="rounded p-1 text-ink-3 hover:bg-surface-2 hover:text-amber-700" aria-label="Pin note" title="Add to pinned notes"><Pin size={13} /></button>}
                              {(c.isDraft ? c.memberId === ws.me.id : t.canManageNotes) && <button onClick={() => delNote(c.id)} className="rounded p-1 text-ink-3 hover:bg-surface-2 hover:text-danger" aria-label="Delete note" title="Delete"><Trash2 size={13} /></button>}
                            </div>
                            {editing?.id === c.id ? (
                              <form onSubmit={(e) => { e.preventDefault(); saveEdit(); }}>
                                <textarea autoFocus value={editing.body} onChange={(e) => setEditing({ ...editing, body: e.target.value })} rows={3} aria-label="Edit note"
                                  className="w-full rounded-lg border border-line bg-surface px-2.5 py-1.5 text-[14px] outline-none focus:border-brand focus:ring-3 focus:ring-brand/15" />
                                <div className="mt-1.5 flex justify-end gap-2"><Button size="sm" type="button" onClick={() => setEditing(null)}>Cancel</Button><Button size="sm" variant="primary" disabled={!editing.body.trim()}>Save</Button></div>
                              </form>
                            ) : <p className="whitespace-pre-wrap text-[14.5px] leading-relaxed">{c.body}{c.editedAt && <span className="ml-1.5 text-[11.5px] text-ink-3">(edited)</span>}</p>}
                          </div>
                        </li>
                      ))}
                    </ol>
                  )}
                </div>
              )}

              {tab === "details" && (
                <div className="flex flex-col gap-4">
                  <TaskFields f={t} set={(k, v) => patch({ [k]: v })} projects={projects} />
                  <RepeatFields f={t} set={(b) => patch(b)} live />
                </div>
              )}

              {tab === "time" && (
                t.entries.length === 0 ? <p className="py-10 text-center text-sm text-ink-2">No time tracked yet. The timer starts when an assignee opens the task.</p> : (
                  <ul className="divide-y divide-line rounded-xl border border-line text-[13px]">
                    {t.entries.map((e) => (
                      <li key={e.id} className="flex items-center gap-2 px-3 py-2">
                        <Avatar name={member(e.memberId)?.name} color={member(e.memberId)?.color} size={20} />
                        <span className="flex-1">{member(e.memberId)?.name ?? "Someone"} · {new Date(e.startedAt).toLocaleString("en-AU", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}</span>
                        <span className="tnum text-ink-2">{e.endedAt ? hm(Math.round((+new Date(e.endedAt) - +new Date(e.startedAt)) / 1000)) : "running"}</span>
                      </li>
                    ))}
                  </ul>
                )
              )}
            </div>
            <footer className="flex items-center justify-between border-t border-line px-5 py-3 text-xs text-ink-3">
              <span>Created by {member(t.createdBy)?.name ?? "someone"} · {new Date(t.createdAt).toLocaleDateString("en-AU")}</span>
              <span className="flex gap-1">
                <Button variant="ghost" size="sm" icon={<Copy size={14} />} onClick={duplicate}>Clone</Button>
                <Button variant="ghost" size="sm" icon={<Trash2 size={14} />} onClick={del}>Delete</Button>
              </span>
            </footer>
          </>
        )}
      </aside>
    </div>
  );
}

function ProjectsButton({ projects, onChange }: { projects: Project[]; onChange: () => void }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const toast = useToast();
  const COLORS = ["#5B47E0", "#0EA5E9", "#10B981", "#F59E0B", "#EF4444", "#EC4899", "#64748B"];
  const save = async (p: Partial<Project>) => { try { await api("/api/projects", { method: "POST", json: p }); onChange(); } catch (e) { toast((e as Error).message, "error"); } };
  return (
    <>
      <Button className="h-10" onClick={() => setOpen(true)}>Projects</Button>
      <Modal open={open} onClose={() => setOpen(false)} title="Projects" width={480} footer={<Button variant="primary" onClick={() => setOpen(false)}>Done</Button>}>
        <ul className="mb-3 divide-y divide-line rounded-xl border border-line">
          {projects.map((p) => (
            <li key={p.id} className="flex items-center gap-2 px-3 py-2">
              <input type="color" aria-label="Colour" value={p.color} onChange={(e) => save({ ...p, color: e.target.value })} className="size-6 rounded border-0 bg-transparent p-0" />
              <span className={cx("flex-1 text-sm", p.archived && "text-ink-3 line-through")}>{p.name}</span>
              <Button size="sm" variant="ghost" onClick={() => save({ ...p, archived: !p.archived })}>{p.archived ? "Restore" : "Archive"}</Button>
            </li>
          ))}
          {!projects.length && <li className="px-3 py-5 text-center text-sm text-ink-2">No projects yet.</li>}
        </ul>
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (name.trim()) { save({ name, color: COLORS[projects.length % COLORS.length] }); setName(""); } }}>
          <Input placeholder="New project, e.g. Simram Social Media" value={name} onChange={(e) => setName(e.target.value)} />
          <Button variant="primary" disabled={!name.trim()}>Add</Button>
        </form>
      </Modal>
    </>
  );
}
