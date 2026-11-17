"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ArrowDown, ArrowUp, ArrowUpDown, Bell, BellRing, CalendarDays, ChevronLeft, ChevronRight, ExternalLink, Search, Table2, Trash2 } from "lucide-react";
import { Avatar, Button, Input, Select, api, cx, useToast } from "@/components/ui";
import { useWorkspace } from "@/components/workspace";
import type { TodoRow } from "@/lib/todos";

const PRI: Record<string, { label: string; rank: number; cls: string }> = {
  critical: { label: "Critical", rank: 0, cls: "bg-red-100 text-red-800 dark:bg-red-500/15 dark:text-red-300" },
  urgent: { label: "Urgent", rank: 1, cls: "bg-red-100 text-red-800 dark:bg-red-500/15 dark:text-red-300" },
  high: { label: "High", rank: 2, cls: "bg-amber-100 text-amber-900 dark:bg-amber-500/15 dark:text-amber-200" },
  normal: { label: "—", rank: 3, cls: "text-ink-3" },
  low: { label: "Low", rank: 4, cls: "text-ink-3" },
};
const today = () => new Date().toLocaleDateString("en-CA");
const weekEnd = () => { const d = new Date(); d.setDate(d.getDate() + (7 - ((d.getDay() + 6) % 7)) - 1); return d.toLocaleDateString("en-CA"); };
const fmtDue = (d: string) => new Date(d + "T00:00:00").toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" });
type SortKey = "title" | "source" | "priority" | "dueDate" | "who" | "status" | "remarks";

export function TodoView() {
  const ws = useWorkspace();
  const toast = useToast();
  const all = (ws.me.perms.todo ?? 0) >= 2;
  const [who, setWho] = useState("me");
  const [view, setView] = useState<"table" | "calendar">("table");
  const [rows, setRows] = useState<TodoRow[] | null>(null);
  const [q, setQ] = useState("");
  const [status, setStatus] = useState<"open" | "done" | "all">("open");
  const [source, setSource] = useState<"all" | "todo" | "task">("all");
  const [pri, setPri] = useState("any");
  const [due, setDue] = useState("any");
  const [sort, setSort] = useState<{ k: SortKey; dir: 1 | -1 }>({ k: "dueDate", dir: 1 });
  const [draft, setDraft] = useState({ title: "", memberId: ws.me.id ?? "", dueDate: "", remarks: "", critical: false });

  const load = useCallback(() => api<TodoRow[]>(`/api/todos?who=${who}`).then(setRows).catch((e) => toast(e.message, "error")), [who, toast]);
  useEffect(() => { load(); }, [load]);
  const member = (id: string | null) => ws.team.find((m) => m.id === id);

  const add = async () => {
    if (!draft.title.trim()) return;
    try {
      await api("/api/todos", { method: "POST", json: { ...draft, dueDate: draft.dueDate || null } });
      setDraft((d) => ({ ...d, title: "", remarks: "", critical: false })); load();
    } catch (e) { toast((e as Error).message, "error"); }
  };
  const patch = async (r: TodoRow, b: Record<string, unknown>) => {
    setRows((x) => x?.map((y) => (y.id === r.id ? { ...y, ...b } as TodoRow : y)) ?? x);
    try { await api(`/api/todos/${r.id}?source=${r.source}`, { method: "PATCH", json: b }); if ("status" in b || "remarks" in b) load(); }
    catch (e) { toast((e as Error).message, "error"); load(); }
  };
  const del = async (r: TodoRow) => {
    if (!confirm(`Delete “${r.title}”?`)) return;
    try { await api(`/api/todos/${r.id}`, { method: "DELETE" }); load(); } catch (e) { toast((e as Error).message, "error"); }
  };

  const counts = useMemo(() => ({ open: rows?.filter((r) => r.status === "open").length ?? 0, done: rows?.filter((r) => r.status === "done").length ?? 0 }), [rows]);
  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    const t = today(), we = weekEnd();
    const val = (r: TodoRow, k: SortKey): string | number => k === "priority" ? PRI[r.priority]?.rank ?? 9 : k === "dueDate" ? r.dueDate ?? "9999" : k === "who" ? member(r.memberIds[0] ?? null)?.name ?? "" : k === "remarks" ? r.remarks ?? "" : (r[k] as string) ?? "";
    return (rows ?? []).filter((r) =>
      (status === "all" || r.status === status) && (source === "all" || r.source === source) &&
      (pri === "any" || (pri === "critical" ? r.critical : r.priority === pri)) &&
      (due === "any" || (due === "overdue" ? !!r.dueDate && r.dueDate < t && r.status === "open" : due === "today" ? r.dueDate === t : due === "week" ? !!r.dueDate && r.dueDate >= t && r.dueDate <= we : !r.dueDate)) &&
      (!s || [r.title, r.remarks ?? "", ...r.memberIds.map((id) => member(id)?.name ?? "")].some((x) => x.toLowerCase().includes(s))))
      .sort((a, b) => { const x = val(a, sort.k), y = val(b, sort.k); return (x < y ? -1 : x > y ? 1 : 0) * sort.dir; });
  }, [rows, q, status, source, pri, due, sort]); // eslint-disable-line react-hooks/exhaustive-deps

  const th = (k: SortKey, label: string) => (
    <th className="px-3 py-2.5 font-medium" aria-sort={sort.k === k ? (sort.dir === 1 ? "ascending" : "descending") : undefined}>
      <button onClick={() => setSort((x) => ({ k, dir: x.k === k ? (x.dir === 1 ? -1 : 1) : 1 }))} className="inline-flex items-center gap-1 hover:text-ink">
        {label}{sort.k === k ? (sort.dir === 1 ? <ArrowUp size={12} /> : <ArrowDown size={12} />) : <ArrowUpDown size={12} className="opacity-40" />}
      </button>
    </th>
  );

  return (
    <div className="mx-auto flex max-w-[1500px] flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[26px] font-semibold tracking-tight">To-do list</h1>
          <p className="text-sm text-ink-2">Your personal list. Everything assigned to you in Tasks shows up here too.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Select aria-label="Whose list" value={who} onChange={(e) => setWho(e.target.value)} className="!w-52">
            <option value="me">My to-do list</option>
            {all && <option value="all">Everyone&apos;s</option>}
            {all && ws.team.filter((m) => m.id !== ws.me.id && m.active !== false).map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
          </Select>
          <div className="flex rounded-lg border border-line bg-surface p-0.5">
            {([["table", "Table", Table2], ["calendar", "Calendar", CalendarDays]] as const).map(([k, l, I]) => (
              <button key={k} onClick={() => setView(k)} aria-pressed={view === k} className={cx("flex items-center gap-1.5 rounded-md px-3 py-1.5 text-[13px]", view === k ? "bg-surface-2 font-semibold" : "text-ink-2")}><I size={14} />{l}</button>
            ))}
          </div>
        </div>
      </div>

      <form onSubmit={(e) => { e.preventDefault(); add(); }} className="grid gap-2 rounded-2xl border border-line bg-surface p-3 lg:grid-cols-[2fr_1fr_160px_2fr_auto_auto] lg:items-center">
        <Input placeholder="What needs to be done?" value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} aria-label="What needs to be done" />
        <Select aria-label="Pending with" value={draft.memberId} onChange={(e) => setDraft({ ...draft, memberId: e.target.value })}>
          {ws.team.filter((m) => m.active !== false).map((m) => <option key={m.id} value={m.id}>{m.id === ws.me.id ? `${m.name} (me)` : m.name}</option>)}
        </Select>
        <Input type="date" aria-label="Due date" value={draft.dueDate} onChange={(e) => setDraft({ ...draft, dueDate: e.target.value })} />
        <Input placeholder="Remarks (optional)" value={draft.remarks} onChange={(e) => setDraft({ ...draft, remarks: e.target.value })} aria-label="Remarks" />
        <label className="flex items-center gap-2 px-1 text-sm"><input type="checkbox" className="size-4 accent-[var(--brand)]" checked={draft.critical} onChange={(e) => setDraft({ ...draft, critical: e.target.checked })} />Critical</label>
        <Button variant="primary" disabled={!draft.title.trim()}>Add</Button>
      </form>

      <div className="grid gap-2 lg:grid-cols-[2fr_1fr_1fr_1fr_1fr] lg:items-end">
        <label className="relative">
          <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-3" /><span className="sr-only">Search</span>
          <Input className="pl-8" placeholder="Search to-dos, remarks, people" value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
        <Filter label="Status" value={status} onChange={(v) => setStatus(v as "open")} options={[["open", `Open (${counts.open})`], ["done", `Done (${counts.done})`], ["all", "All"]]} />
        <Filter label="Source" value={source} onChange={(v) => setSource(v as "all")} options={[["all", "All"], ["todo", "To-do"], ["task", "Task"]]} />
        <Filter label="Priority" value={pri} onChange={setPri} options={[["any", "Any"], ["critical", "Critical"], ["urgent", "Urgent"], ["high", "High"], ["normal", "Normal"], ["low", "Low"]]} />
        <Filter label="Due" value={due} onChange={setDue} options={[["any", "Any time"], ["overdue", "Overdue"], ["today", "Today"], ["week", "This week"], ["none", "No date"]]} />
      </div>

      {!rows ? <p className="py-16 text-center text-sm text-ink-2">Loading…</p> : view === "calendar" ? <TodoCalendar rows={shown} /> : (
        <div className="overflow-hidden rounded-2xl border border-line bg-surface">
          <div className="relative overflow-x-auto">
            <table className="w-full min-w-[1080px] text-left text-sm">
              <thead className="border-b border-line bg-surface-2/60 text-[13px] text-ink-2">
                <tr><th className="w-10 px-3"><span className="sr-only">Done</span></th>{th("title", "Task")}{th("source", "Source")}{th("priority", "Priority")}{th("dueDate", "Due")}{th("who", "Pending with / assigned")}{th("status", "Status")}{th("remarks", "Remarks")}<th className="w-28 px-3"><span className="sr-only">Actions</span></th></tr>
              </thead>
              <tbody className="divide-y divide-line">
                {shown.map((r) => <Row key={`${r.source}-${r.id}`} r={r} member={member} patch={patch} del={del} />)}
              </tbody>
            </table>
          </div>
          {!shown.length && <p className="px-4 py-12 text-center text-sm text-ink-2">{status === "open" ? "Nothing open. Add a to-do above." : "Nothing matches these filters."}</p>}
        </div>
      )}
    </div>
  );
}

function Filter({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: [string, string][] }) {
  return (
    <label className="block">
      <span className="mb-1 block text-[12.5px] text-ink-2">{label}</span>
      <Select value={value} onChange={(e) => onChange(e.target.value)}>{options.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select>
    </label>
  );
}

function Row({ r, member, patch, del }: { r: TodoRow; member: (id: string | null) => { name: string; color: string } | undefined; patch: (r: TodoRow, b: Record<string, unknown>) => void; del: (r: TodoRow) => void }) {
  const ws = useWorkspace();
  const [remark, setRemark] = useState(r.source === "task" ? "" : r.remarks ?? "");
  const [remindOpen, setRemindOpen] = useState(false);
  const overdue = !!r.dueDate && r.dueDate < today() && r.status === "open";
  const p = r.critical ? PRI.critical : PRI[r.priority] ?? PRI.normal;
  const people = r.memberIds.map((id) => member(id)).filter(Boolean) as { name: string; color: string }[];
  const canEdit = r.source === "todo";
  return (
    <tr className={cx("align-top", r.status === "done" && "opacity-60")}>
      <td className="px-3 py-3"><input type="checkbox" className="mt-0.5 size-4 accent-[var(--brand)]" aria-label={`Mark “${r.title}” ${r.status === "done" ? "open" : "done"}`} checked={r.status === "done"} onChange={(e) => patch(r, { status: e.target.checked ? "done" : "open" })} /></td>
      <td className="px-3 py-3 font-medium">
        {r.source === "task" ? <Link href={`/tasks?task=${r.id}`} className="hover:underline">{r.title}</Link> : r.title}
        {r.createdBy && r.createdBy !== ws.me.id && r.source === "todo" && <span className="block text-[12px] font-normal text-ink-3">from {member(r.createdBy)?.name ?? "someone"}</span>}
      </td>
      <td className="px-3 py-3"><span className={cx("rounded-full px-2 py-0.5 text-[12px]", r.source === "task" ? "bg-brand-soft text-brand-ink" : "bg-surface-2 text-ink-2")}>{r.source === "task" ? "Task" : "To-do"}</span></td>
      <td className="px-3 py-3">
        {canEdit ? (
          <button onClick={() => patch(r, { critical: !r.critical })} title={r.critical ? "Unmark critical" : "Mark critical"} className={cx("rounded-full px-2 py-0.5 text-[12px]", p.cls, !r.critical && "hover:bg-surface-2")}>{r.critical ? "Critical" : "—"}</button>
        ) : <span className={cx("rounded-full px-2 py-0.5 text-[12px]", p.cls)}>{p.label}</span>}
      </td>
      <td className={cx("whitespace-nowrap px-3 py-3", overdue ? "font-semibold text-danger" : "text-ink-2")}>
        {canEdit ? (
          <label className="relative block">
            <span>{r.dueDate ? `${fmtDue(r.dueDate)}${overdue ? " · overdue" : ""}` : <span className="text-ink-3">Add date</span>}</span>
            <input type="date" aria-label="Due date" value={r.dueDate ?? ""} onChange={(e) => patch(r, { dueDate: e.target.value || null })} className="absolute inset-0 cursor-pointer opacity-0" />
          </label>
        ) : r.dueDate ? `${fmtDue(r.dueDate)}${overdue ? " · overdue" : ""}` : "—"}
      </td>
      <td className="px-3 py-3">
        {canEdit ? (
          <Select aria-label="Pending with" value={r.memberIds[0]} onChange={(e) => patch(r, { memberId: e.target.value, memberIds: [e.target.value] })} className="!h-8 !w-44 text-[13px]">
            {ws.team.filter((m) => m.active !== false || m.id === r.memberIds[0]).map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
          </Select>
        ) : (
          <span className="flex flex-wrap items-center gap-1.5">{people.map((m) => <span key={m.name} className="inline-flex items-center gap-1"><Avatar name={m.name} color={m.color} size={20} />{m.name}</span>)}</span>
        )}
      </td>
      <td className="px-3 py-3">{r.status === "done" ? "Done" : "Open"}</td>
      <td className="px-3 py-2">
        {r.source === "task" && r.remarks && <p className="mb-1 line-clamp-2 text-[12.5px] text-ink-2" title={r.remarks}>{r.remarks}</p>}
        <textarea rows={1} value={remark} onChange={(e) => setRemark(e.target.value)} aria-label="Remark"
          onBlur={() => { if (r.source === "todo" ? remark !== (r.remarks ?? "") : remark.trim()) { patch(r, { remarks: remark }); if (r.source === "task") setRemark(""); } }}
          placeholder={r.source === "task" ? "Add a note to the task" : "Add a remark"}
          className="min-h-8 w-full min-w-48 resize-y rounded-lg border border-transparent bg-transparent px-2 py-1 text-[13px] outline-none hover:border-line focus:border-brand focus:bg-surface" />
      </td>
      <td className="whitespace-nowrap px-3 py-2.5 text-right">
        {canEdit && (
          <span className="relative inline-block">
            <button onClick={() => setRemindOpen((o) => !o)} className={cx("rounded p-1.5 hover:bg-surface-2", r.remindAt ? "text-brand" : "text-ink-3")} aria-label="Reminder" title={r.remindAt ? `Reminder ${new Date(r.remindAt).toLocaleString("en-AU", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}` : "Set a reminder"}>
              {r.remindAt ? <BellRing size={16} /> : <Bell size={16} />}
            </button>
            {remindOpen && <Remind at={r.remindAt} onClose={() => setRemindOpen(false)} onSave={(v) => { patch(r, { remindAt: v }); setRemindOpen(false); }} />}
          </span>
        )}
        {r.source === "task" && <Link href={`/tasks?task=${r.id}`} className="inline-block rounded p-1.5 text-ink-3 hover:bg-surface-2 hover:text-ink" aria-label="Open task"><ExternalLink size={16} /></Link>}
        {canEdit && <button onClick={() => del(r)} className="rounded p-1.5 text-ink-3 hover:bg-surface-2 hover:text-danger" aria-label={`Delete “${r.title}”`}><Trash2 size={16} /></button>}
      </td>
    </tr>
  );
}

function Remind({ at, onClose, onSave }: { at: string | null; onClose: () => void; onSave: (v: string | null) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const local = (iso: string) => { const d = new Date(iso); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16); };
  const [v, setV] = useState(at ? local(at) : local(new Date(Date.now() + 3600_000).toISOString()));
  useEffect(() => { const c = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) onClose(); }; document.addEventListener("mousedown", c); return () => document.removeEventListener("mousedown", c); }, [onClose]);
  return (
    <div ref={box} className="anim-pop absolute right-0 top-9 z-30 w-64 rounded-xl border border-line bg-surface p-3 text-left shadow-pop">
      <p className="mb-2 text-[13px] font-semibold">Remind me</p>
      <Input type="datetime-local" value={v} onChange={(e) => setV(e.target.value)} aria-label="Reminder time" />
      <div className="mt-2 flex justify-between gap-2">
        {at ? <Button size="sm" variant="ghost" onClick={() => onSave(null)}>Clear</Button> : <span />}
        <Button size="sm" variant="primary" onClick={() => onSave(new Date(v).toISOString())}>Save</Button>
      </div>
    </div>
  );
}

function TodoCalendar({ rows }: { rows: TodoRow[] }) {
  const [cursor, setCursor] = useState(() => new Date());
  const key = (d: Date) => d.toLocaleDateString("en-CA");
  const first = new Date(cursor.getFullYear(), cursor.getMonth(), 1);
  const start = new Date(first); start.setDate(1 - ((first.getDay() + 6) % 7));
  const days = Array.from({ length: 42 }, (_, i) => { const d = new Date(start); d.setDate(start.getDate() + i); return d; });
  const [sel, setSel] = useState<string | null>(null);
  const list = sel ? rows.filter((r) => r.dueDate === sel) : [];
  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
      <div className="overflow-hidden rounded-2xl border border-line bg-surface">
        <div className="flex items-center gap-2 border-b border-line px-4 py-2.5">
          <Button size="sm" variant="ghost" onClick={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() - 1, 1))} aria-label="Previous month"><ChevronLeft size={16} /></Button>
          <Button size="sm" onClick={() => setCursor(new Date())}>Today</Button>
          <Button size="sm" variant="ghost" onClick={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1))} aria-label="Next month"><ChevronRight size={16} /></Button>
          <p className="font-semibold">{cursor.toLocaleDateString("en-AU", { month: "long", year: "numeric" })}</p>
        </div>
        <div className="grid grid-cols-7 border-b border-line text-center text-xs font-medium text-ink-3">{["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => <div key={d} className="py-1.5">{d}</div>)}</div>
        <div className="grid grid-cols-7">
          {days.map((d) => {
            const items = rows.filter((r) => r.dueDate === key(d));
            const late = items.some((r) => r.status === "open" && key(d) < today());
            return (
              <button key={key(d)} onClick={() => setSel(key(d))} className={cx("min-h-24 border-b border-r border-line p-1.5 text-left hover:bg-surface-2/60", d.getMonth() !== cursor.getMonth() && "bg-surface-2/50", sel === key(d) && "ring-2 ring-inset ring-brand")}>
                <span className={cx("mb-1 block text-right text-xs", key(d) === today() ? "font-bold text-brand" : "text-ink-2")}>{d.getDate()}</span>
                {items.slice(0, 3).map((r) => <span key={r.source + r.id} className={cx("mb-0.5 block truncate rounded px-1 text-[11.5px]", r.status === "done" ? "text-ink-3 line-through" : late ? "bg-red-50 text-red-800 dark:bg-red-500/10 dark:text-red-300" : "bg-brand-softer")}>{r.title}</span>)}
                {items.length > 3 && <span className="text-[11px] text-ink-3">+{items.length - 3} more</span>}
              </button>
            );
          })}
        </div>
      </div>
      <aside className="rounded-2xl border border-line bg-surface p-4">
        <p className="mb-2 font-semibold">{sel ? new Date(sel + "T00:00:00").toLocaleDateString("en-AU", { weekday: "long", day: "numeric", month: "long" }) : "Pick a day"}</p>
        {sel && !list.length && <p className="text-sm text-ink-2">Nothing due.</p>}
        <ul className="flex flex-col gap-2">
          {list.map((r) => (
            <li key={r.source + r.id} className="rounded-lg border border-line px-3 py-2 text-sm">
              {r.source === "task" ? <Link href={`/tasks?task=${r.id}`} className="font-medium hover:underline">{r.title}</Link> : <span className="font-medium">{r.title}</span>}
              <span className="block text-[12px] text-ink-3">{r.source === "task" ? "Task" : "To-do"} · {r.status === "done" ? "Done" : "Open"}{r.critical ? " · Critical" : ""}</span>
            </li>
          ))}
        </ul>
      </aside>
    </div>
  );
}
