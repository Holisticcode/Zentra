"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { LayoutGrid, Search, Table2, Timer } from "lucide-react";
import { Avatar, Input, Select, api, cx } from "@/components/ui";
import { useWorkspace } from "@/components/workspace";
import type { TeamBoard } from "@/lib/teamboard";
import { STATUS, hm } from "../tasks/TasksView";

type Person = TeamBoard["people"][number];
const PRESENCE = {
  online: { label: "Online", dot: "bg-emerald-500" },
  away: { label: "Away", dot: "bg-amber-400" },
  offline: { label: "Offline", dot: "bg-slate-400" },
} as const;
const time = (d: string | Date | null) => (d ? new Date(d).toLocaleTimeString("en-AU", { hour: "numeric", minute: "2-digit" }) : "—");
const hms = (sec: number) => `${Math.floor(sec / 3600)}:${String(Math.floor((sec % 3600) / 60)).padStart(2, "0")}:${String(sec % 60).padStart(2, "0")}`;
const lastSeen = (d: string | Date | null) => {
  if (!d) return "Never signed in";
  const dt = new Date(d);
  const sameDay = dt.toDateString() === new Date().toDateString();
  return `Last seen ${sameDay ? time(dt) : dt.toLocaleDateString("en-AU", { day: "numeric", month: "short" }) + " " + time(dt)}`;
};

export function TeamView() {
  const ws = useWorkspace();
  const [data, setData] = useState<TeamBoard | null>(null);
  const [view, setView] = useState<"cards" | "attendance">("cards");
  const [q, setQ] = useState("");
  const [dept, setDept] = useState("");
  const [state, setState] = useState("");
  const [who, setWho] = useState("");
  const [, tick] = useState(0);
  const load = () => api<TeamBoard>("/api/team/dashboard").then(setData).catch(() => {});
  useEffect(() => { load(); const t = setInterval(load, 30_000); const s = setInterval(() => tick((n) => n + 1), 1000); return () => { clearInterval(t); clearInterval(s); }; }, []);

  const depts = ws.masters.filter((m) => m.kind === "department");
  const shown = useMemo(() => (data?.people ?? []).filter((p) =>
    (!dept || p.department === depts.find((d) => d.id === dept)?.name) && (!state || p.presence === state) &&
    (!q.trim() || p.name.toLowerCase().includes(q.trim().toLowerCase()))), [data, dept, state, q]); // eslint-disable-line react-hooks/exhaustive-deps
  const count = (s: string) => (data?.people ?? []).filter((p) => p.presence === s).length;

  return (
    <div className="mx-auto flex max-w-[1500px] flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[26px] font-semibold tracking-tight">Team dashboard</h1>
          <p className="text-sm text-ink-2">Every employee: who&apos;s online, when they signed in and out, time worked, and what they&apos;re working on. Pick one person to see everything about them. Updates every 30 seconds.</p>
        </div>
        <div className="flex gap-2 text-[13px]">
          {(["online", "away", "offline"] as const).map((s) => (
            <button key={s} onClick={() => setState((x) => (x === s ? "" : s))} className={cx("flex items-center gap-1.5 rounded-full border px-3 py-1.5", state === s ? "border-ink bg-ink text-surface" : "border-line bg-surface")}>
              <span className={cx("size-2 rounded-full", PRESENCE[s].dot)} />{PRESENCE[s].label} <span className="tnum opacity-70">{count(s)}</span>
            </button>
          ))}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <label className="relative w-full sm:w-72">
          <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-3" /><span className="sr-only">Search people</span>
          <Input className="pl-8" placeholder="Search people" value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
        <Select aria-label="Employee" value={who} onChange={(e) => setWho(e.target.value)} className="!w-56">
          <option value="">Everyone ({data?.people.length ?? 0})</option>
          {(data?.people ?? []).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </Select>
        {!who && depts.length > 0 && (
          <Select aria-label="Department" value={dept} onChange={(e) => setDept(e.target.value)} className="!w-52">
            <option value="">All departments</option>{depts.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </Select>
        )}
        <div className="ml-auto flex rounded-lg border border-line bg-surface p-0.5">
          {([["cards", "Cards", LayoutGrid], ["attendance", "Attendance", Table2]] as const).map(([k, l, I]) => (
            <button key={k} onClick={() => setView(k)} className={cx("flex items-center gap-1.5 rounded-md px-3 py-1.5 text-[13px]", view === k ? "bg-surface-2 font-semibold" : "text-ink-2")}><I size={14} />{l}</button>
          ))}
        </div>
      </div>

      {!data ? <p className="py-16 text-center text-sm text-ink-2">Loading…</p> : who && data.people.find((p) => p.id === who) ? (
        <PersonDetail p={data.people.find((p) => p.id === who)!} weekStart={data.weekStart} />
      ) : view === "cards" ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3 [&>*]:min-w-0">
          {shown.map((p) => <Card key={p.id} p={p} />)}
          {!shown.length && <p className="col-span-full py-12 text-center text-sm text-ink-2">No one matches.</p>}
        </div>
      ) : <Attendance people={shown} weekStart={data.weekStart} />}
    </div>
  );
}

function Stat({ label, value, tone }: { label: string; value: string | number; tone?: "danger" }) {
  return (
    <div className="rounded-xl bg-surface-2 px-3 py-2.5">
      <p className="text-[12.5px] text-ink-2">{label}</p>
      <p className={cx("text-[20px] font-semibold leading-tight tnum", tone === "danger" && Number(value) > 0 && "text-danger")}>{value}</p>
    </div>
  );
}

function Card({ p }: { p: Person }) {
  const running = p.timer ? Math.floor((Date.now() - +new Date(p.timer.startedAt)) / 1000) : 0;
  const working = !!p.timer;
  const pres = PRESENCE[p.presence];
  return (
    <article className={cx("flex flex-col gap-3 rounded-2xl border-2 bg-surface p-4", working ? "border-emerald-500/70" : "border-line")}>
      <header className="flex items-center gap-3">
        <span className="relative"><Avatar name={p.name} color={p.color} size={46} /><span className={cx("absolute bottom-0 right-0 size-3 rounded-full ring-2 ring-surface", pres.dot)} /></span>
        <div className="min-w-0">
          <p className="truncate text-[17px] font-semibold">{p.name}</p>
          <p className="truncate text-[13px] text-ink-2">{[p.designation, p.department].filter(Boolean).join(" · ") || p.email || "—"}</p>
        </div>
      </header>
      {working ? (
        <Link href={`/tasks?task=${p.timer!.taskId}`} className="flex items-center gap-3 rounded-xl bg-emerald-500/10 px-3 py-2.5 text-emerald-800 hover:bg-emerald-500/15 dark:text-emerald-300">
          <Timer size={18} />
          <span className="min-w-0 flex-1"><span className="block text-[12.5px] font-semibold">Working on</span><span className="block truncate text-[14px] underline underline-offset-2">{p.timer!.title}</span></span>
          <span className="font-semibold tnum">{hms(running)}</span>
        </Link>
      ) : (
        <p className="flex items-center gap-2.5 rounded-xl bg-surface-2 px-3 py-2.5 text-[14px] text-ink-2"><Timer size={17} className="text-ink-3" /> No task timer running</p>
      )}
      <p className="flex items-center justify-between text-[13.5px]">
        <span className="flex items-center gap-2"><span className={cx("size-2.5 rounded-full", pres.dot)} />{pres.label}</span>
        <span className="text-ink-2">{p.presence === "offline" ? lastSeen(p.lastSeenAt) : p.shift ?? ""}</span>
      </p>
      <div className="grid grid-cols-2 gap-2">
        <Stat label={p.lateMin ? `Signed in · ${p.lateMin}m late` : "Signed in"} value={time(p.signedInAt)} />
        <Stat label="Signed out" value={p.signedOutAt ? time(p.signedOutAt) : p.signedInAt ? (p.presence === "offline" ? time(p.lastSeenAt) : "Still on") : "—"} />
        <Stat label="Worked this week" value={hm(p.workedWeek)} />
        <Stat label="Away this week" value={hm(p.awayWeek)} />
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Stat label="Open tasks" value={p.openTasks} />
        <Stat label="Overdue" value={p.overdue} tone="danger" />
        <Stat label="Closed" value={p.closedWeek} />
        <Stat label="Time" value={hm(p.timeWeek)} />
      </div>
      <section>
        <p className="mb-1.5 text-[11.5px] font-semibold tracking-wide text-ink-3">TASKS</p>
        {p.tasks.length ? (
          <ul className="flex flex-col gap-1.5">
            {p.tasks.slice(0, 5).map((t) => (
              <li key={t.id}>
                <Link href={`/tasks?task=${t.id}`} className="flex items-center gap-2 text-[13.5px] hover:underline">
                  <span className="size-2 shrink-0 rounded-full" style={{ background: STATUS[t.status]?.color }} />
                  <span className="min-w-0 flex-1 truncate">{t.title}</span>
                  <span className="shrink-0 text-[12px] text-ink-3">{[STATUS[t.status]?.label, t.dueDate && new Date(t.dueDate + "T00:00:00").toLocaleDateString("en-AU", { day: "numeric", month: "short" }), t.projectName].filter(Boolean).join(" · ")}</span>
                </Link>
              </li>
            ))}
          </ul>
        ) : <p className="text-[13.5px] text-ink-2">No open tasks</p>}
        {p.tasks.length > 5 && <p className="mt-1 text-[12.5px] text-ink-3">+{p.tasks.length - 5} more — choose {p.name.split(" ")[0]} in Employee to see all</p>}
      </section>
      <section>
        <p className="mb-1.5 text-[11.5px] font-semibold tracking-wide text-ink-3">PLANNER THIS WEEK</p>
        {p.planner.length ? (
          <ul className="flex flex-col gap-1 text-[13.5px]">
            {p.planner.map((e) => <li key={e.id} className="flex justify-between gap-2"><span className="truncate">{e.title}</span><span className="shrink-0 text-ink-3">{new Date(e.startsAt).toLocaleString("en-AU", { weekday: "short", hour: "numeric", minute: "2-digit" })}</span></li>)}
          </ul>
        ) : <p className="text-[13.5px] text-ink-2">Nothing in the planner this week</p>}
      </section>
    </article>
  );
}

/** One employee: their card, this week day by day, and every open task. */
function PersonDetail({ p, weekStart }: { p: Person; weekStart: string }) {
  return (
    <div className="grid gap-4 lg:grid-cols-[380px_1fr] [&>*]:min-w-0">
      <Card p={p} />
      <div className="flex flex-col gap-4">
        <Attendance people={[p]} weekStart={weekStart} />
        <section className="overflow-hidden rounded-2xl border border-line bg-surface">
          <h2 className="border-b border-line px-4 py-2.5 text-[14px] font-semibold">Open tasks · {p.tasks.length}</h2>
          {p.tasks.length ? (
            <ul className="divide-y divide-line">
              {p.tasks.map((t) => (
                <li key={t.id}>
                  <Link href={`/tasks?task=${t.id}`} className="flex items-center gap-3 px-4 py-2.5 text-[14px] hover:bg-surface-2/60">
                    <span className="size-2 shrink-0 rounded-full" style={{ background: STATUS[t.status]?.color }} />
                    <span className="min-w-0 flex-1 truncate">{t.title}</span>
                    <span className="shrink-0 text-[12.5px] text-ink-3">{STATUS[t.status]?.label}</span>
                    <span className={cx("w-24 shrink-0 text-right text-[12.5px] tnum", t.dueDate && t.dueDate < new Date().toLocaleDateString("en-CA") ? "font-semibold text-danger" : "text-ink-2")}>
                      {t.dueDate ? new Date(t.dueDate + "T00:00:00").toLocaleDateString("en-AU", { day: "numeric", month: "short" }) : "No date"}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : <p className="px-4 py-6 text-center text-sm text-ink-2">No open tasks</p>}
        </section>
        <p className="text-[12.5px] text-ink-2">Longer periods, CSV downloads and task reports are in <Link href="/reports" className="font-medium text-brand hover:underline">Reports</Link>.</p>
      </div>
    </div>
  );
}

function Attendance({ people, weekStart }: { people: Person[]; weekStart: string }) {
  const days = Array.from({ length: 7 }, (_, i) => { const d = new Date(weekStart + "T00:00:00"); d.setDate(d.getDate() + i); return d.toLocaleDateString("en-CA"); });
  return (
    <div className="overflow-hidden rounded-2xl border border-line bg-surface">
      <div className="relative overflow-x-auto">
        <table className="w-full min-w-[980px] text-left text-[13px]">
          <thead className="bg-surface-2/70 text-ink-2">
            <tr><th className="px-4 py-2.5 font-semibold">Employee</th>
              {days.map((d) => <th key={d} className="px-2 font-semibold">{new Date(d + "T00:00:00").toLocaleDateString("en-AU", { weekday: "short", day: "numeric" })}</th>)}
              <th className="px-3 font-semibold">Week</th></tr>
          </thead>
          <tbody className="divide-y divide-line">
            {people.map((p) => (
              <tr key={p.id}>
                <td className="px-4 py-2.5"><span className="flex items-center gap-2"><Avatar name={p.name} color={p.color} size={24} />{p.name}</span></td>
                {days.map((d) => {
                  const a = p.days.find((x) => x.day === d);
                  return (
                    <td key={d} className="px-2 py-2 align-top">
                      {a ? (<><span className="block font-medium tnum">{time(a.signedInAt)}–{a.signedOutAt ? time(a.signedOutAt) : time(a.lastSeenAt)}</span><span className="block text-ink-3 tnum">{hm(a.worked)} worked</span></>) : <span className="text-ink-3">—</span>}
                    </td>
                  );
                })}
                <td className="px-3 font-semibold tnum">{hm(p.workedWeek)}<span className="block font-normal text-ink-3">{hm(p.awayWeek)} away</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="border-t border-line px-4 py-2.5 text-xs text-ink-3">Times come from Zentra being open: signed in = first activity of the day, signed out = sign-out or last activity. Away = Zentra open but no keyboard or mouse for 5 minutes. Download it under Config → Import & export.</p>
    </div>
  );
}
