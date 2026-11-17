"use client";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { ArrowDown, ArrowUp, ArrowUpDown, Download } from "lucide-react";
import { Avatar, Button, Input, Select, api, cx, useToast } from "@/components/ui";
import { useWorkspace } from "@/components/workspace";

type Tab = "attendance" | "tasks" | "leads" | "calls" | "followups";
type Preset = "today" | "week" | "last7" | "month" | "lastmonth" | "custom";
const PRESETS: [Preset, string][] = [["today", "Today"], ["week", "This week"], ["last7", "Last 7 days"], ["month", "This month"], ["lastmonth", "Last month"], ["custom", "Custom"]];
const iso = (d: Date) => d.toLocaleDateString("en-CA");
function presetRange(p: Preset): [string, string] {
  const t = new Date(); const d = (n: number) => { const x = new Date(t); x.setDate(x.getDate() + n); return x; };
  if (p === "today") return [iso(t), iso(t)];
  if (p === "week") return [iso(d(-((t.getDay() + 6) % 7))), iso(t)];
  if (p === "last7") return [iso(d(-6)), iso(t)];
  if (p === "month") return [iso(new Date(t.getFullYear(), t.getMonth(), 1)), iso(t)];
  return [iso(new Date(t.getFullYear(), t.getMonth() - 1, 1)), iso(new Date(t.getFullYear(), t.getMonth(), 0))];
}
const hm = (sec: number | null) => { if (sec == null) return "—"; const h = Math.floor(sec / 3600), m = Math.round((sec % 3600) / 60); return h ? `${h}h ${String(m).padStart(2, "0")}m` : `${m}m`; };
const dur = (sec: number | null) => { if (sec == null) return "—"; const d = Math.floor(sec / 86400); return d ? `${d}d ${Math.floor((sec % 86400) / 3600)}h` : hm(sec); };
const time = (v: string | null) => (v ? new Date(v).toLocaleTimeString("en-AU", { hour: "numeric", minute: "2-digit" }) : "—");
const dayLabel = (d: string) => new Date(d + "T00:00:00").toLocaleDateString("en-AU", { weekday: "short", day: "numeric", month: "short", year: "numeric" });
const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : "—");

/** A column: header, how to show a row, and the plain value used for sorting and CSV. */
type Col<R> = { h: string; v: (r: R) => string | number | null; show?: (r: R) => ReactNode; num?: boolean };
type TableDef = { title: string; rows: unknown[]; cols: Col<never>[] };

function DataTable<R>({ title, rows, cols, empty }: { title?: string; rows: R[]; cols: Col<R>[]; empty?: string }) {
  const [sort, setSort] = useState<{ i: number; dir: 1 | -1 } | null>(null);
  const sorted = useMemo(() => {
    if (!sort) return rows;
    const c = cols[sort.i];
    return [...rows].sort((a, b) => { const x = c.v(a) ?? "", y = c.v(b) ?? ""; return (x < y ? -1 : x > y ? 1 : 0) * sort.dir; });
  }, [rows, cols, sort]);
  return (
    <section className="overflow-hidden rounded-2xl border border-line bg-surface">
      {title && <h2 className="border-b border-line px-4 py-2.5 text-[14px] font-semibold">{title}</h2>}
      <div className="relative overflow-x-auto">
        <table className="w-full min-w-[720px] text-left text-sm">
          <thead className="bg-surface-2/60 text-[12.5px] text-ink-2">
            <tr>{cols.map((c, i) => (
              <th key={c.h} className={cx("px-4 py-2.5 font-medium", c.num && "text-right")} aria-sort={sort?.i === i ? (sort.dir === 1 ? "ascending" : "descending") : undefined}>
                <button onClick={() => setSort((s) => ({ i, dir: s?.i === i ? (s.dir === 1 ? -1 : 1) : c.num ? -1 : 1 }))} className="inline-flex items-center gap-1 hover:text-ink">
                  {c.h}{sort?.i === i ? (sort.dir === 1 ? <ArrowUp size={12} /> : <ArrowDown size={12} />) : <ArrowUpDown size={12} className="opacity-40" />}
                </button>
              </th>
            ))}</tr>
          </thead>
          <tbody className="divide-y divide-line">
            {sorted.map((r, i) => <tr key={i}>{cols.map((c) => <td key={c.h} className={cx("px-4 py-2.5", c.num && "text-right tnum")}>{c.show ? c.show(r) : c.v(r) ?? "—"}</td>)}</tr>)}
          </tbody>
        </table>
      </div>
      {!rows.length && <p className="px-4 py-8 text-center text-sm text-ink-2">{empty ?? "Nothing in this period."}</p>}
    </section>
  );
}

function Stat({ label, value }: { label: string; value: string | number }) {
  return <div className="px-5 py-4"><p className="text-[13px] text-ink-2">{label}</p><p className="text-[26px] font-semibold leading-tight tnum">{value}</p></div>;
}
const Person = ({ name, color }: { name: string; color?: string }) => <span className="flex items-center gap-2"><Avatar name={name} color={color} size={26} /><span className="font-medium">{name}</span></span>;

function toCsv(tables: TableDef[]) {
  const esc = (v: unknown) => { const s = v == null ? "" : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  return tables.map((t) => [t.title, t.cols.map((c) => esc(c.h)).join(","), ...(t.rows as never[]).map((r) => t.cols.map((c) => esc(c.v(r))).join(","))].join("\n")).join("\n\n");
}

export function ReportsView() {
  const ws = useWorkspace();
  const toast = useToast();
  const everyone = ws.me.role === "owner" || (ws.me.perms.reports ?? 0) >= 2;
  const tabs = ([["attendance", "Attendance"], ["tasks", "Tasks"], ["leads", "Leads"], ["calls", "Calls"], ["followups", "Follow-ups"]] as [Tab, string][])
    .filter(([k]) => (k === "leads" || k === "followups" ? (ws.me.perms.leads ?? 0) >= 1 : k === "calls" ? (ws.me.perms.calls ?? 0) >= 1 : true));
  const [tab, setTab] = useState<Tab>("attendance");
  const [preset, setPreset] = useState<Preset>("last7");
  const [[from, to], setRange] = useState(presetRange("last7"));
  const [who, setWho] = useState("");
  const [people, setPeople] = useState<{ id: string; name: string; canLogin: boolean }[]>([]);
  const [data, setData] = useState<unknown>(null);
  useEffect(() => { api<{ id: string; name: string; canLogin: boolean }[]>("/api/reports?type=people").then(setPeople).catch(() => {}); }, []);
  const load = useCallback(() => {
    setData(null);
    api(`/api/reports?${new URLSearchParams({ type: tab, from, to, ...(who ? { who } : {}) })}`).then(setData).catch((e) => toast(e.message, "error"));
  }, [tab, from, to, who, toast]);
  useEffect(() => { load(); }, [load]);
  const pick = (p: Preset) => { setPreset(p); if (p !== "custom") setRange(presetRange(p)); };

  const tables = useMemo<TableDef[]>(() => {
    if (!data) return [];
    if (tab === "attendance") {
      const d = data as { byPerson: { name: string; color: string; days: number; workedSec: number; awaySec: number; taskSec: number; avgSec: number }[]; daily: { day: string; name: string; color: string; signedInAt: string; signedOutAt: string | null; stillOn: boolean; awaySec: number; workedSec: number; taskSec: number }[] };
      return [
        { title: "By employee", rows: d.byPerson, cols: [
          { h: "Employee", v: (r: (typeof d.byPerson)[number]) => r.name, show: (r: (typeof d.byPerson)[number]) => <Person name={r.name} color={r.color} /> },
          { h: "Days", v: (r) => r.days, num: true }, { h: "Worked", v: (r) => r.workedSec, show: (r) => hm(r.workedSec), num: true },
          { h: "Away", v: (r) => r.awaySec, show: (r) => hm(r.awaySec), num: true }, { h: "Task time", v: (r) => r.taskSec, show: (r) => hm(r.taskSec), num: true },
          { h: "Average per day", v: (r) => r.avgSec, show: (r) => hm(r.avgSec), num: true },
        ] as Col<(typeof d.byPerson)[number]>[] },
        { title: "Day by day", rows: d.daily, cols: [
          { h: "Date", v: (r) => r.day, show: (r) => dayLabel(r.day) }, { h: "Employee", v: (r) => r.name, show: (r) => <Person name={r.name} color={r.color} /> },
          { h: "Signed in", v: (r) => r.signedInAt, show: (r) => time(r.signedInAt) },
          { h: "Signed out", v: (r) => r.signedOutAt ?? "", show: (r) => (r.stillOn ? <span className="rounded-full bg-emerald-500/12 px-2 py-0.5 text-[12px] font-medium text-emerald-700 dark:text-emerald-300">Still on</span> : time(r.signedOutAt)) },
          { h: "Away", v: (r) => r.awaySec, show: (r) => hm(r.awaySec), num: true }, { h: "Worked", v: (r) => r.workedSec, show: (r) => <strong>{hm(r.workedSec)}</strong>, num: true },
          { h: "Task time", v: (r) => r.taskSec, show: (r) => hm(r.taskSec), num: true },
        ] as Col<(typeof d.daily)[number]>[] },
      ] as TableDef[];
    }
    if (tab === "tasks") {
      const d = data as { byPerson: { name: string; color: string; assigned: number; completed: number; open: number; overdue: number; avgTakenSec: number | null; onTimePct: number | null; workedSec: number }[]; completed: { id: string; title: string; completedAt: string; dueDate: string | null; takenSec: number | null; late: boolean; people: string[] }[] };
      return [
        { title: "By employee", rows: d.byPerson, cols: [
          { h: "Employee", v: (r) => r.name, show: (r) => <Person name={r.name} color={r.color} /> },
          { h: "Assigned", v: (r) => r.assigned, num: true }, { h: "Completed", v: (r) => r.completed, num: true }, { h: "Open now", v: (r) => r.open, num: true },
          { h: "Overdue now", v: (r) => r.overdue, show: (r) => <span className={r.overdue ? "font-semibold text-danger" : ""}>{r.overdue}</span>, num: true },
          { h: "Avg time taken", v: (r) => r.avgTakenSec, show: (r) => dur(r.avgTakenSec), num: true },
          { h: "On time", v: (r) => r.onTimePct, show: (r) => (r.onTimePct == null ? "—" : `${r.onTimePct}%`), num: true },
          { h: "Time worked", v: (r) => r.workedSec, show: (r) => hm(r.workedSec), num: true },
        ] as Col<(typeof d.byPerson)[number]>[] },
        { title: "Completed in this period", rows: d.completed, cols: [
          { h: "Task", v: (r) => r.title, show: (r) => <Link href={`/tasks?task=${r.id}`} className="font-medium hover:underline">{r.title}</Link> },
          { h: "Done by", v: (r) => r.people.join(", ") }, { h: "Completed", v: (r) => r.completedAt, show: (r) => new Date(r.completedAt).toLocaleDateString("en-AU", { day: "numeric", month: "short" }) },
          { h: "Due", v: (r) => r.dueDate ?? "", show: (r) => (r.dueDate ? <span className={r.late ? "text-danger" : ""}>{new Date(r.dueDate + "T00:00:00").toLocaleDateString("en-AU", { day: "numeric", month: "short" })}{r.late ? " · late" : ""}</span> : "—") },
          { h: "Time taken", v: (r) => r.takenSec, show: (r) => dur(r.takenSec), num: true },
        ] as Col<(typeof d.completed)[number]>[] },
      ] as TableDef[];
    }
    if (tab === "leads") {
      const d = data as Record<"bySource" | "byCampaign" | "byOwner", { key: string; leads: number; contacted: number; enrolled: number; lost: number }[]> & { byStage: { key: string; n: number }[] };
      type L = (typeof d.bySource)[number];
      const cols = (h: string): Col<L>[] => [
        { h, v: (r) => r.key, show: (r) => <span className="font-medium">{r.key}</span> }, { h: "Leads", v: (r) => r.leads, num: true },
        { h: "Contacted", v: (r) => r.contacted, show: (r) => `${r.contacted} · ${pct(r.contacted, r.leads)}`, num: true },
        { h: "Enrolled", v: (r) => r.enrolled, show: (r) => `${r.enrolled} · ${pct(r.enrolled, r.leads)}`, num: true }, { h: "Not interested", v: (r) => r.lost, num: true },
      ];
      return [
        { title: "By source", rows: d.bySource, cols: cols("Source") }, { title: "By campaign", rows: d.byCampaign, cols: cols("Campaign") },
        { title: "By owner", rows: d.byOwner, cols: cols("Owner") },
        { title: "By stage now", rows: d.byStage, cols: [{ h: "Stage", v: (r: { key: string }) => r.key }, { h: "Leads", v: (r: { n: number }) => r.n, num: true }] as Col<{ key: string; n: number }>[] },
      ] as TableDef[];
    }
    if (tab === "calls") {
      const d = data as { byPerson: { key: string; calls: number; connected: number; talkSec: number; avgSec: number }[]; byDay: { day: string; calls: number }[] };
      return [
        { title: "By employee", rows: d.byPerson, cols: [
          { h: "Employee", v: (r) => r.key, show: (r) => <span className="font-medium">{r.key}</span> }, { h: "Calls", v: (r) => r.calls, num: true },
          { h: "Connected", v: (r) => r.connected, show: (r) => `${r.connected} · ${pct(r.connected, r.calls)}`, num: true },
          { h: "Talk time", v: (r) => r.talkSec, show: (r) => hm(r.talkSec), num: true }, { h: "Average call", v: (r) => r.avgSec, show: (r) => hm(r.avgSec), num: true },
        ] as Col<(typeof d.byPerson)[number]>[] },
        { title: "By day", rows: d.byDay, cols: [{ h: "Date", v: (r: { day: string }) => r.day, show: (r: { day: string }) => dayLabel(r.day) }, { h: "Calls", v: (r: { calls: number }) => r.calls, num: true }] as Col<{ day: string; calls: number }>[] },
      ] as TableDef[];
    }
    const d = data as { key: string; open: number; dueToday: number; overdue: number; noFollowUp: number; neverCalled: number }[];
    return [{ title: "Follow-ups by owner (right now)", rows: d, cols: [
      { h: "Owner", v: (r) => r.key, show: (r) => <span className="font-medium">{r.key}</span> }, { h: "Open leads", v: (r) => r.open, num: true },
      { h: "Due today", v: (r) => r.dueToday, num: true }, { h: "Overdue", v: (r) => r.overdue, show: (r) => <span className={r.overdue ? "font-semibold text-danger" : ""}>{r.overdue}</span>, num: true },
      { h: "No follow-up set", v: (r) => r.noFollowUp, num: true }, { h: "Never called", v: (r) => r.neverCalled, num: true },
    ] as Col<(typeof d)[number]>[] }] as TableDef[];
  }, [data, tab]);

  const download = () => {
    const blob = new Blob([toCsv(tables)], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob);
    a.download = `zentra-${tab}-${tab === "followups" ? iso(new Date()) : `${from}-to-${to}`}.csv`; a.click(); URL.revokeObjectURL(a.href);
  };
  const intro: Record<Tab, string> = {
    attendance: "Who signed in and out each day, how long they were away and how long they worked. Only people with a sign-in are listed.",
    tasks: "Tasks assigned and completed, how long they took from assignment to completion, and how many were finished by their due date.",
    leads: "Leads that came in during the period, and how many were contacted and enrolled — by source, campaign and owner.",
    calls: "Calls logged or received through the call integration, by person and by day.",
    followups: "Open leads per owner right now: follow-ups due today, overdue, missing, and leads never called.",
  };
  const att = tab === "attendance" && data ? (data as { summary: { days: number; workedSec: number; awaySec: number; people: number } }).summary : null;

  return (
    <div className="mx-auto flex max-w-[1500px] flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[26px] font-semibold tracking-tight">Reports</h1>
          <p className="text-sm text-ink-2">{intro[tab]}{!everyone && " You see your own numbers."}</p>
        </div>
        <Button icon={<Download size={15} />} onClick={download} disabled={!tables.length}>Download CSV</Button>
      </div>
      <div className="flex flex-wrap rounded-xl border border-line bg-surface p-0.5 self-start" role="tablist" aria-label="Report">
        {tabs.map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={cx("rounded-lg px-4 py-2 text-[14px]", tab === k ? "bg-brand font-semibold text-white" : "text-ink-2 hover:text-ink")}>{l}</button>)}
      </div>
      <div className="flex flex-wrap items-end gap-3">
        {tab !== "followups" && (
          <div className="flex flex-wrap rounded-xl border border-line bg-surface p-0.5" role="group" aria-label="Period">
            {PRESETS.map(([k, l]) => <button key={k} onClick={() => pick(k)} aria-pressed={preset === k} className={cx("rounded-lg px-3.5 py-1.5 text-[14px]", preset === k ? "bg-surface-2 font-semibold shadow-sm" : "text-ink-2")}>{l}</button>)}
          </div>
        )}
        {tab !== "followups" && preset === "custom" && (
          <div className="flex items-end gap-2">
            <label><span className="mb-1 block text-[12.5px] text-ink-2">From</span><Input type="date" value={from} max={to} onChange={(e) => e.target.value && setRange([e.target.value, to])} /></label>
            <label><span className="mb-1 block text-[12.5px] text-ink-2">To</span><Input type="date" value={to} min={from} onChange={(e) => e.target.value && setRange([from, e.target.value])} /></label>
          </div>
        )}
        {everyone && (
          <label className="w-56"><span className="mb-1 block text-[12.5px] text-ink-2">Employee</span>
            <Select value={who} onChange={(e) => setWho(e.target.value)}><option value="">Everyone</option>{people.filter((p) => tab !== "attendance" || p.canLogin).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select>
          </label>
        )}
      </div>
      {!data ? <p className="py-16 text-center text-sm text-ink-2">Loading…</p> : (
        <>
          {att && (
            <div className="grid grid-cols-2 divide-line overflow-hidden rounded-2xl border border-line bg-surface sm:grid-cols-4 sm:divide-x">
              <Stat label="Days with activity" value={att.days} /><Stat label="Total worked" value={hm(att.workedSec)} />
              <Stat label="Total away" value={hm(att.awaySec)} /><Stat label="People" value={att.people} />
            </div>
          )}
          {tables.map((t) => <DataTable key={t.title} title={t.title} rows={t.rows as never[]} cols={t.cols as Col<never>[]} />)}
        </>
      )}
    </div>
  );
}
