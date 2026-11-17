"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ArrowUpRight, PhoneCall } from "lucide-react";
import { Avatar, Card, SourceMark, StagePill, cx, hueFor, useOnChanged } from "@/components/ui";
import { useContactPanel, useFmt } from "@/components/workspace";
import type { DashboardData } from "@/lib/dashboard";
import type { SalesSummary } from "@/lib/analytics";
import { SalesWidgets, TargetWidgets } from "./SalesWidgets";

const RANGE_LABELS: [string, string][] = [["7d", "7 days"], ["30d", "30 days"], ["90d", "90 days"], ["all", "All time"]];

export function DashboardView({ data, range, summary }: { data: DashboardData; range: string; summary: SalesSummary }) {
  const router = useRouter();
  const panel = useContactPanel();
  const fmt = useFmt();
  useOnChanged(() => router.refresh());
  const k = data.kpis;
  const go = (q: string) => router.push(`/contacts?${q}`);

  return (
    <div className="mx-auto flex max-w-[1400px] flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[26px] font-semibold tracking-tight">Dashboard</h1>
          <p className="text-sm text-ink-2">{data.total} leads in the last {range === "all" ? "while" : RANGE_LABELS.find((r) => r[0] === range)?.[1]}. Click any number or bar to see the leads behind it.</p>
        </div>
        <div className="flex rounded-lg border border-line bg-surface p-0.5" role="tablist" aria-label="Date range">
          {RANGE_LABELS.map(([key, label]) => (
            <Link key={key} href={`/dashboard?range=${key}`} role="tab" aria-selected={range === key}
              className={cx("rounded-md px-3 py-1.5 text-[13px] transition-colors", range === key ? "bg-ink text-surface font-medium" : "text-ink-2 hover:text-ink")}>
              {label}
            </Link>
          ))}
        </div>
      </div>

      <SalesWidgets s={summary} />

      <h2 className="-mb-1 mt-2 text-[17px] font-semibold tracking-tight">Calling & conversion</h2>
      {/* Headline numbers */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <Metric label="New leads this week" value={k.newWeek} sub="Since Monday" onClick={() => go("created=week")} />
          <Metric label="Enrolled this month" value={k.enrolledMonth} sub="Moved to Enrolled since the 1st" onClick={() => go("created=enrolled-month")} accent />
          <Metric label="In follow-up" value={k.inFollowUp} sub="Open leads with a call booked" onClick={() => go("followup=open")} />
          <Metric label="Enrolment rate" value={`${Math.round(k.conversion * 100)}%`} sub={`${k.enrolled} enrolled of closed leads`} onClick={() => go("stage=Enrolled")} />
        </div>

      {/* Who to call + why leads drop */}
      <div className="grid gap-4 lg:grid-cols-[1.15fr_1fr]">
        <Card className="overflow-hidden">
          <div className="grid grid-cols-3 border-b border-line">
            <QueueStat label="Due today" value={k.dueToday} tone="brand" onClick={() => go("followup=today")} />
            <QueueStat label="Overdue" value={k.overdue} tone={k.overdue ? "danger" : "muted"} onClick={() => go("followup=overdue")} />
            <QueueStat label="Not called yet" value={k.notCalled} tone={k.notCalled ? "warn" : "muted"} onClick={() => go("followup=uncalled")} />
          </div>
          <div className="flex items-center justify-between px-5 pb-1 pt-3.5">
            <h2 className="text-[15px] font-semibold">Call next</h2>
            <Link href="/follow-ups" className="inline-flex items-center gap-1 text-[13px] font-medium text-brand-ink hover:underline">All follow-ups <ArrowUpRight size={14} /></Link>
          </div>
          {data.dueList.length === 0 ? (
            <p className="px-5 pb-5 pt-2 text-sm text-ink-2">No one is waiting for a call. New leads from Meta and Google will show up here.</p>
          ) : (
            <ul className="px-2 pb-2">
              {data.dueList.map((c) => (
                <li key={c.id}>
                  <button onClick={() => panel.open(c.id)} className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left hover:bg-surface-2">
                    <Avatar name={c.fullName} color={hueFor(c.fullName)} size={30} />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5 text-sm font-medium"><span className="truncate">{c.fullName}</span><SourceMark source={c.source} size={14} /></span>
                      <span className="block text-xs text-ink-3 tnum">{c.phone ?? "No mobile"} · {c.callAttempts} call{c.callAttempts === 1 ? "" : "s"}</span>
                    </span>
                    <StagePill stage={c.stage} className="hidden sm:inline-flex" />
                    <span className={cx("w-20 text-right text-xs font-medium tnum", fmt.overdue(c.nextFollowUp) ? "text-danger" : "text-ink-2")}>
                      {fmt.overdue(c.nextFollowUp) ? fmt.date(c.nextFollowUp) : "Today"}
                    </span>
                    <PhoneCall size={15} className="text-ink-3" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card className="p-5">
          <ChartHead title="Why leads aren't enrolling" sub="Outcome reasons, most common first" />
          <ReasonBars rows={data.outcomes.filter((o) => o.outcome !== "Enrolled")} onPick={(o) => go(`outcome=${encodeURIComponent(o)}`)} />
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="p-5">
          <ChartHead title="Leads by stage" sub="Click a bar to open those leads" />
          <div className="h-[260px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.stages} margin={{ top: 18, right: 4, left: -18, bottom: 0 }} barCategoryGap={10}>
                <CartesianGrid vertical={false} stroke="var(--line)" />
                <XAxis dataKey="stage" tickLine={false} axisLine={false} interval={0} tick={{ fontSize: 11, fill: "var(--ink-2)" }} tickFormatter={(v: string) => (v === "Not interested" ? "Not int." : v)} />
                <YAxis allowDecimals={false} tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: "var(--ink-3)" }} />
                <Tooltip cursor={{ fill: "var(--surface-2)" }} content={<Tip unit="leads" />} />
                <Bar dataKey="count" radius={[4, 4, 0, 0]} className="cursor-pointer" onClick={(d) => go(`stage=${encodeURIComponent((d as unknown as { stage: string }).stage)}`)}
                  label={{ position: "top", fontSize: 11, fill: "var(--ink-2)" }}>
                  {data.stages.map((s) => (
                    <Cell key={s.stage} fill={s.stage === "Enrolled" ? "#16A34A" : s.stage === "Not interested" ? "var(--ink-3)" : "var(--brand)"} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
        <Card className="p-5">
          <ChartHead title="Team" sub="Leads owned, calls made and enrolments" />
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-ink-3">
                <th className="pb-2 font-medium">Owner</th>
                <th className="pb-2 text-right font-medium">Leads</th>
                <th className="pb-2 text-right font-medium">Calls</th>
                <th className="pb-2 text-right font-medium">Enrolled</th>
              </tr>
            </thead>
            <tbody>
              {data.owners.map((o) => (
                <tr key={o.id} className="cursor-pointer border-t border-line hover:bg-surface-2" onClick={() => go(`owner=${o.id}`)}>
                  <td className="py-2.5"><span className="flex items-center gap-2"><Avatar name={o.name} color={o.color} size={24} />{o.name}</span></td>
                  <td className="py-2.5 text-right tnum">{o.leads}</td>
                  <td className="py-2.5 text-right tnum">{o.calls}</td>
                  <td className="py-2.5 text-right font-semibold tnum">{o.enrolled}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {!data.owners.length && <p className="text-sm text-ink-2">Add team members in Settings to share out leads.</p>}
          <div className="mt-4 border-t border-line pt-4">
            <p className="mb-2 text-xs font-medium text-ink-3">Sources</p>
            <div className="flex flex-wrap gap-2">
              {data.sources.map((s) => (
                <button key={s.source} onClick={() => go(`source=${s.source}`)} className="inline-flex items-center gap-1.5 rounded-lg border border-line px-2.5 py-1 text-[13px] hover:bg-surface-2">
                  <SourceMark source={s.source} size={14} />{s.source}<b className="tnum">{s.count}</b>
                </button>
              ))}
            </div>
          </div>
        </Card>
      </div>

      <Card className="p-5">
          <ChartHead title="New leads per day" sub="Last 30 days, by where they came from" />
          <div className="mb-2 flex flex-wrap gap-4 text-[13px]">
            {(["Meta", "Google", "Other"] as const).map((s, i) => (
              <span key={s} className="inline-flex items-center gap-1.5 text-ink-2">
                <span className="size-2.5 rounded-sm" style={{ background: `var(--series-${i + 1})` }} />
                {s} <b className="font-semibold text-ink tnum">{data.daily.reduce((a, d) => a + d[s], 0)}</b>
              </span>
            ))}
          </div>
          <div className="h-[230px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.daily} margin={{ top: 4, right: 4, left: -22, bottom: 0 }} barCategoryGap={2}>
                <CartesianGrid vertical={false} stroke="var(--line)" />
                <XAxis dataKey="label" tickLine={false} axisLine={false} interval={4} tick={{ fontSize: 11, fill: "var(--ink-3)" }} />
                <YAxis allowDecimals={false} tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: "var(--ink-3)" }} />
                <Tooltip cursor={{ fill: "var(--surface-2)" }} content={<StackTip />} />
                <Bar dataKey="Meta" stackId="a" fill="var(--series-1)" stroke="var(--surface)" strokeWidth={1} />
                <Bar dataKey="Google" stackId="a" fill="var(--series-2)" stroke="var(--surface)" strokeWidth={1} />
                <Bar dataKey="Other" stackId="a" fill="var(--series-3)" stroke="var(--surface)" strokeWidth={1} radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

      <h2 className="-mb-1 mt-2 text-[17px] font-semibold tracking-tight">Targets</h2>
      <TargetWidgets s={summary} />
    </div>
  );
}

function QueueStat({ label, value, tone, onClick }: { label: string; value: number; tone: "brand" | "danger" | "warn" | "muted"; onClick: () => void }) {
  return (
    <button onClick={onClick} className="group border-r border-line px-5 py-4 text-left last:border-r-0 hover:bg-surface-2">
      <p className="text-[13px] text-ink-2">{label}</p>
      <p className={cx(
        "mt-1 text-[34px] font-semibold leading-none tracking-tight tnum",
        tone === "brand" && "text-brand-ink", tone === "danger" && "text-danger", tone === "warn" && "text-warn", tone === "muted" && "text-ink-3",
      )}>{value}</p>
    </button>
  );
}

function Metric({ label, value, sub, onClick, accent }: { label: string; value: number | string; sub?: string; onClick: () => void; accent?: boolean }) {
  return (
    <button onClick={onClick} className={cx("group flex flex-col justify-between rounded-2xl border p-4 text-left transition-colors", accent ? "border-transparent bg-brand text-white hover:brightness-110" : "border-line bg-surface hover:border-line-strong")}>
      <span className={cx("flex items-center justify-between text-[13px]", accent ? "text-white/80" : "text-ink-2")}>
        {label}<ArrowUpRight size={14} className="opacity-0 transition-opacity group-hover:opacity-100" />
      </span>
      <span className="mt-2 text-[30px] font-semibold leading-none tracking-tight tnum">{value}</span>
      <span className={cx("mt-1.5 text-xs", accent ? "text-white/75" : "text-ink-3")}>{sub ?? "\u00a0"}</span>
    </button>
  );
}

function ChartHead({ title, sub }: { title: string; sub: string }) {
  return (
    <div className="mb-3">
      <h2 className="text-[15px] font-semibold">{title}</h2>
      <p className="text-xs text-ink-3">{sub}</p>
    </div>
  );
}

function ReasonBars({ rows, onPick }: { rows: { outcome: string; count: number }[]; onPick: (o: string) => void }) {
  const sorted = [...rows].sort((a, b) => b.count - a.count);
  const max = Math.max(1, ...sorted.map((r) => r.count));
  const total = sorted.reduce((a, r) => a + r.count, 0);
  if (!sorted.length) return <p className="text-sm text-ink-2">No outcome reasons recorded yet.</p>;
  return (
    <ul className="flex flex-col gap-1">
      {sorted.map((r) => (
        <li key={r.outcome}>
          <button onClick={() => onPick(r.outcome)} className="group grid w-full grid-cols-[150px_1fr_64px] items-center gap-3 rounded-lg px-1.5 py-1 text-left hover:bg-surface-2">
            <span className="truncate text-[13px]">{r.outcome}</span>
            <span className="h-3.5 overflow-hidden rounded-r-[4px] bg-transparent">
              <span className="block h-full rounded-r-[4px] bg-brand/75 transition-colors group-hover:bg-brand" style={{ width: `${(r.count / max) * 100}%` }} />
            </span>
            <span className="text-right text-[13px] tnum"><b>{r.count}</b> <span className="text-ink-3">{Math.round((r.count / total) * 100)}%</span></span>
          </button>
        </li>
      ))}
    </ul>
  );
}

type TipProps = { active?: boolean; payload?: { value: number; name: string; payload: Record<string, unknown> }[]; label?: string; unit?: string };
function Tip({ active, payload, unit }: TipProps) {
  if (!active || !payload?.length) return null;
  const p = payload[0];
  return (
    <div className="rounded-lg border border-line bg-surface px-3 py-2 text-[13px] shadow-pop">
      <p className="font-medium">{String(p.payload.stage ?? p.name)}</p>
      <p className="text-ink-2"><b className="text-ink tnum">{p.value}</b> {unit}</p>
    </div>
  );
}
function StackTip({ active, payload, label }: TipProps) {
  if (!active || !payload?.length) return null;
  const total = payload.reduce((a, p) => a + p.value, 0);
  return (
    <div className="rounded-lg border border-line bg-surface px-3 py-2 text-[13px] shadow-pop">
      <p className="mb-1 font-medium">{label} · {total} lead{total === 1 ? "" : "s"}</p>
      {[...payload].reverse().map((p, i) => (
        <p key={p.name} className="flex items-center gap-2 text-ink-2">
          <span className="size-2 rounded-sm" style={{ background: `var(--series-${3 - i})` }} />{p.name}<b className="ml-auto pl-4 text-ink tnum">{p.value}</b>
        </p>
      ))}
    </div>
  );
}
