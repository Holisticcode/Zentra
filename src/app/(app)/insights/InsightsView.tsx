"use client";
import Link from "next/link";
import { Card, cx } from "@/components/ui";
import { stageColor, STAGE_KEYS } from "@/lib/constants";
import type { Insights } from "@/lib/analytics";
import { useMoney } from "../dashboard/SalesWidgets";

const DOW = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const mins = (m: number | null | undefined) => (m == null ? "—" : m < 60 ? `${m} min` : m < 1440 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${Math.round(m / 144) / 10} days`);

function Stat({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <Card className="px-5 py-4">
      <p className="text-[13px] font-medium text-ink-2">{label}</p>
      <p className="mt-1 text-[26px] font-semibold tracking-tight tnum">{value}</p>
      <p className="mt-0.5 text-[12.5px] text-ink-3">{sub}</p>
    </Card>
  );
}

export function InsightsView({ d }: { d: Insights }) {
  const money = useMoney();
  const totalFunnel = d.funnel.reduce((a, x) => a + x.n, 0);
  const maxFunnel = Math.max(1, ...d.funnel.map((x) => x.n));
  const heatMax = Math.max(1, ...d.heat.map((h) => h.n));
  const months = [...new Set(d.lostTrend.map((x) => x.period))].sort();
  const reasons = [...new Set(d.lostTrend.map((x) => x.reason))].sort((a, b) => d.lostTrend.filter((x) => x.reason === b).reduce((s, x) => s + x.n, 0) - d.lostTrend.filter((x) => x.reason === a).reduce((s, x) => s + x.n, 0));
  const lostMax = Math.max(1, ...d.lostTrend.map((x) => x.n));
  const monthLabel = new Date(d.month + "-01T00:00:00").toLocaleDateString("en-AU", { month: "long" });

  return (
    <div className="mx-auto flex max-w-[1300px] flex-col gap-5">
      <div>
        <h1 className="text-[26px] font-semibold tracking-tight">Insights</h1>
        <p className="text-sm text-ink-2">How fast leads are worked, where the good ones come from, why they&apos;re lost, and where this month is heading.</p>
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label={`${monthLabel} on pace for`} value={`${d.projection.projectedLeads} leads`} sub={`${d.projection.leads} so far · day ${d.dayOfMonth} of ${d.daysInMonth}`} />
        <Stat label="Enrolments on pace for" value={String(d.projection.projectedEnrolled)} sub={`${d.projection.enrolled} enrolled so far this month`} />
        <Stat label="Speed to first call" value={mins(d.speed?.median_min)} sub={d.speed?.total ? `median · ${Math.round(((d.speed.within_hour ?? 0) / d.speed.total) * 100)}% called within an hour (30 days)` : "No calls logged in the last 30 days"} />
        <Stat label="Calls per enrolment" value={d.callsToEnrol == null ? "—" : String(d.callsToEnrol)} sub="Average call attempts before enrolling (90 days)" />
      </div>

      {d.stale > 0 && (
        <Link href="/contacts?followup=overdue" className="flex items-center justify-between rounded-2xl border border-amber-400/50 bg-amber-500/8 px-5 py-3 text-sm hover:bg-amber-500/12">
          <span><strong className="tnum">{d.stale}</strong> open leads haven&apos;t been contacted for 7+ days.</span><span className="font-medium text-brand-ink">See overdue follow-ups →</span>
        </Link>
      )}

      <div className="grid gap-4 lg:grid-cols-2 [&>*]:min-w-0">
        <Card className="p-5">
          <h2 className="text-[15px] font-semibold">Where leads are now</h2>
          <p className="mb-3 text-[12.5px] text-ink-3">Leads created in the last 90 days, by current stage</p>
          <ul className="flex flex-col gap-2">
            {STAGE_KEYS.map((s) => {
              const n = d.funnel.find((x) => x.stage === s)?.n ?? 0;
              return (
                <li key={s}>
                  <Link href={`/contacts?stage=${encodeURIComponent(s)}`} className="grid grid-cols-[110px_1fr_70px] items-center gap-3 text-[13px] hover:opacity-80">
                    <span className="truncate">{s}</span>
                    <span className="h-3 rounded-r" style={{ width: `${Math.max(1, (n / maxFunnel) * 100)}%`, background: stageColor(s), borderTopLeftRadius: 0 }} />
                    <span className="text-right tnum text-ink-2">{n} · {totalFunnel ? Math.round((n / totalFunnel) * 100) : 0}%</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </Card>
        <Card className="overflow-hidden">
          <h2 className="px-5 pt-4 text-[15px] font-semibold">Lead quality by source</h2>
          <p className="px-5 pb-2 text-[12.5px] text-ink-3">Last 90 days — which sources actually enrol</p>
          <div className="relative overflow-x-auto"><table className="w-full min-w-[440px] text-[13px]">
            <thead className="text-ink-3"><tr className="border-b border-line"><th className="px-5 py-1.5 text-left font-medium">Source</th><th className="px-2 text-right font-medium">Leads</th><th className="px-2 text-right font-medium">Enrolled</th><th className="px-2 text-right font-medium">Lost</th><th className="px-5 text-right font-medium">Enrol rate</th></tr></thead>
            <tbody className="divide-y divide-line">
              {d.sourceQuality.map((s) => {
                const rate = s.leads ? s.enrolled / s.leads : 0;
                return (
                  <tr key={s.source}>
                    <td className="px-5 py-2">{s.source}</td><td className="px-2 text-right tnum">{s.leads}</td><td className="px-2 text-right tnum">{s.enrolled}</td><td className="px-2 text-right tnum text-ink-2">{s.lost}</td>
                    <td className="px-5 text-right"><span className="inline-flex items-center gap-2 tnum"><span className="h-1.5 w-14 overflow-hidden rounded-full bg-surface-2"><span className="block h-full rounded-full bg-ok" style={{ width: `${Math.min(100, rate * 300)}%` }} /></span>{(rate * 100).toFixed(1)}%</span></td>
                  </tr>
                );
              })}
              {!d.sourceQuality.length && <tr><td colSpan={5} className="px-5 py-8 text-center text-ink-2">No leads in the last 90 days.</td></tr>}
            </tbody>
          </table></div>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1.25fr_1fr] [&>*]:min-w-0">
        <Card className="overflow-hidden">
          <h2 className="px-5 pt-4 text-[15px] font-semibold">Why leads are lost, month by month</h2>
          <p className="px-5 pb-3 text-[12.5px] text-ink-3">Leads moved to Not interested, by outcome reason (darker = more)</p>
          {!months.length ? <p className="px-5 pb-8 text-center text-sm text-ink-2">No lost leads in the last 6 months.</p> : (
            <div className="relative overflow-x-auto px-5 pb-4">
              <table className="w-full text-[12.5px]">
                <thead><tr><th className="pb-1.5 text-left font-medium text-ink-3">Reason</th>{months.map((m) => <th key={m} className="pb-1.5 text-center font-medium text-ink-3">{new Date(m + "-01T00:00:00").toLocaleDateString("en-AU", { month: "short" })}</th>)}</tr></thead>
                <tbody>
                  {reasons.map((r) => (
                    <tr key={r}>
                      <td className="py-0.5 pr-3">{r}</td>
                      {months.map((m) => {
                        const n = d.lostTrend.find((x) => x.reason === r && x.period === m)?.n ?? 0;
                        return <td key={m} className="p-0.5"><div title={`${r}, ${m}: ${n}`} className={cx("rounded py-1 text-center tnum", n / lostMax > 0.55 ? "text-white" : "text-ink-2")}
                          style={{ background: n ? `color-mix(in oklab, #C2410C ${Math.round(12 + (n / lostMax) * 80)}%, var(--surface))` : "var(--surface-2)" }}>{n || ""}</div></td>;
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
        <Card className="p-5">
          <h2 className="text-[15px] font-semibold">When leads arrive</h2>
          <p className="mb-3 text-[12.5px] text-ink-3">Last 90 days by day and hour — staff the phones for the dark cells</p>
          <div className="overflow-x-auto">
            <div className="grid min-w-[420px] grid-cols-[32px_repeat(24,1fr)] gap-[2px] text-[10px]">
              <span />
              {Array.from({ length: 24 }, (_, h) => <span key={h} className="text-center text-ink-3">{h % 3 === 0 ? (h === 0 ? "12a" : h < 12 ? `${h}a` : h === 12 ? "12p" : `${h - 12}p`) : ""}</span>)}
              {DOW.map((day, di) => [
                <span key={day} className="pr-1 text-right leading-4 text-ink-3">{day}</span>,
                ...Array.from({ length: 24 }, (_, h) => {
                  const n = d.heat.find((x) => x.dow === di + 1 && x.hour === h)?.n ?? 0;
                  return <span key={`${day}${h}`} title={`${day} ${h}:00 — ${n} leads`} className="h-4 rounded-[3px]"
                    style={{ background: n ? `color-mix(in oklab, #5B47E0 ${Math.round(10 + (n / heatMax) * 85)}%, var(--surface))` : "var(--surface-2)" }} />;
                }),
              ])}
            </div>
          </div>
        </Card>
      </div>

      {d.topCampaigns.length > 0 && (
        <Card className="overflow-hidden">
          <div className="flex items-center justify-between px-5 pt-4"><h2 className="text-[15px] font-semibold">Top campaigns, last 3 months</h2><Link href="/campaigns" className="text-[13px] font-medium text-brand-ink hover:underline">All campaigns →</Link></div>
          <div className="relative overflow-x-auto"><table className="mt-2 w-full min-w-[520px] text-[13px]">
            <thead className="text-ink-3"><tr className="border-b border-line"><th className="px-5 py-1.5 text-left font-medium">Campaign</th><th className="px-2 text-right font-medium">Leads</th><th className="px-2 text-right font-medium">Enrolled</th><th className="px-2 text-right font-medium">Revenue</th><th className="px-5 text-right font-medium">Cost / enrolment</th></tr></thead>
            <tbody className="divide-y divide-line">
              {d.topCampaigns.map((c) => (
                <tr key={c.campaign}><td className="px-5 py-2">{c.campaign}</td><td className="px-2 text-right tnum">{c.leads}</td><td className="px-2 text-right tnum">{c.enrolled}</td><td className="px-2 text-right tnum">{money(c.revenue, true)}</td><td className="px-5 text-right tnum">{c.spend && c.enrolled ? money(c.spend / c.enrolled) : "—"}</td></tr>
              ))}
            </tbody>
          </table></div>
        </Card>
      )}
    </div>
  );
}
