"use client";
import Link from "next/link";
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import { Avatar, Card, cx } from "@/components/ui";
import { useWorkspace } from "@/components/workspace";
import type { SalesSummary } from "@/lib/analytics";

// Categorical order is fixed (validated for colour-blind separation); a 6th+ source folds into a grey "Other".
const SOURCE_COLORS = ["#5B47E0", "#0F9F6E", "#D9740B", "#0B7FB8", "#C93F78"];
const OTHER = "#7C8798";
const colorAt = (name: string, i: number) => (name === "Other" ? OTHER : SOURCE_COLORS[i % SOURCE_COLORS.length]);

export function useMoney() {
  const ws = useWorkspace();
  return (n: number, compact = false) => new Intl.NumberFormat(ws.locale || "en-AU", { style: "currency", currency: ws.currency || "AUD", maximumFractionDigits: compact || n >= 1000 ? 0 : 2, notation: compact && n >= 100000 ? "compact" : "standard" }).format(n);
}

function Tile({ label, value, sub, href }: { label: string; value: string | number; sub: string; href?: string }) {
  const body = (
    <Card className="h-full px-5 py-4 transition-colors hover:border-line-strong">
      <p className="text-[12.5px] font-semibold tracking-wide text-ink-2">{label}</p>
      <p className="mt-2 text-[30px] font-semibold leading-none tracking-tight tnum">{value}</p>
      <p className="mt-2 text-[12.5px] text-ink-3">{sub}</p>
    </Card>
  );
  return href ? <Link href={href} className="block">{body}</Link> : body;
}

/** Semicircle gauge: how far the year's lead target is. */
function Gauge({ value, target }: { value: number; target: number | null }) {
  const pct = target ? Math.min(1, value / target) : 0;
  const r = 80, cx0 = 100, cy0 = 96;
  const pt = (p: number) => { const a = Math.PI * (1 - p); return [cx0 + r * Math.cos(a), cy0 - r * Math.sin(a)]; };
  const [ex, ey] = pt(pct);
  const [nx, ny] = pt(pct).map((v, i) => (i === 0 ? cx0 + (v - cx0) * 0.78 : cy0 + (v - cy0) * 0.78));
  return (
    <svg viewBox="0 0 200 120" className="w-full max-w-[280px]" role="img" aria-label={target ? `${value} of ${target} leads` : "No lead target set"}>
      <path d={`M ${cx0 - r} ${cy0} A ${r} ${r} 0 0 1 ${cx0 + r} ${cy0}`} fill="none" stroke="var(--surface-2)" strokeWidth="22" />
      {pct > 0 && <path d={`M ${cx0 - r} ${cy0} A ${r} ${r} 0 0 1 ${ex} ${ey}`} fill="none" stroke="var(--brand)" strokeWidth="22" />}
      <line x1={cx0} y1={cy0} x2={nx} y2={ny} stroke="var(--ink)" strokeWidth="4" strokeLinecap="round" />
      <circle cx={cx0} cy={cy0} r="7" fill="var(--ink)" />
      <text x={cx0 - r} y={cy0 + 18} textAnchor="middle" fontSize="10" fill="var(--ink-3)">0</text>
      <text x={cx0 + r} y={cy0 + 18} textAnchor="middle" fontSize="10" fill="var(--ink-3)">{target ?? "—"}</text>
    </svg>
  );
}

export function SalesWidgets({ s }: { s: SalesSummary }) {
  const money = useMoney();
  const monthName = new Date(s.month + "-01T00:00:00").toLocaleDateString("en-AU", { month: "long" });
  const sources = s.bySource.length > 5 ? [...s.bySource.slice(0, 4), { source: "Other", count: s.bySource.slice(4).reduce((a, x) => a + x.count, 0) }] : s.bySource;
  const totalSrc = sources.reduce((a, x) => a + x.count, 0);

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Tile label="Leads this month" value={s.tiles.leadsMonth} sub={`Created in ${monthName}`} href="/contacts?created=month" />
        <Tile label="Revenue this month" value={money(s.tiles.revenueMonth)} sub={s.tiles.revenueMonth ? "From payments received" : "Arrives through the revenue integration"} />
        <Tile label="Leads in pipeline" value={s.tiles.openPipeline} sub="Open — not enrolled or lost" href="/pipeline" />
        <Tile label="Enrolled this month" value={s.tiles.enrolledMonth} sub={`Moved to Enrolled in ${monthName}`} href="/contacts?created=enrolled-month" />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="overflow-hidden">
          <h2 className="px-5 pb-2 pt-4 text-[15px] font-semibold">Last 3 months</h2>
          <table className="w-full text-[13px]">
            <thead className="text-ink-3"><tr className="border-b border-line"><th className="px-5 py-1.5 text-left font-medium">Month</th><th className="px-2 text-right font-medium">Leads</th><th className="px-2 text-right font-medium">Contacted</th><th className="px-2 text-right font-medium">Enrolled</th><th className="px-5 text-right font-medium">Revenue</th></tr></thead>
            <tbody className="divide-y divide-line">
              {s.last3.map((m) => (
                <tr key={m.period}>
                  <td className="px-5 py-2.5 font-medium">{new Date(m.period + "-01T00:00:00").toLocaleDateString("en-AU", { month: "short", year: "numeric" })}</td>
                  <td className="px-2 text-right tnum">{m.leads}</td>
                  <td className="px-2 text-right tnum">{m.contacted}<span className="block text-[11px] text-ink-3">{m.leads ? Math.round((m.contacted / m.leads) * 100) : 0}%</span></td>
                  <td className="px-2 text-right tnum">{m.enrolled}</td>
                  <td className="px-5 text-right tnum">{money(m.revenue, true)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
        <Card className="p-5">
          <h2 className="text-[15px] font-semibold">Leads by source — {monthName}</h2>
          {totalSrc === 0 ? <p className="py-10 text-center text-sm text-ink-2">No leads this month yet.</p> : (
            <div className="flex items-center gap-4">
              <div className="h-[170px] w-[170px] shrink-0">
                <ResponsiveContainer>
                  <PieChart>
                    <Pie data={sources} dataKey="count" nameKey="source" innerRadius={52} outerRadius={78} paddingAngle={1.5} stroke="var(--surface)" strokeWidth={2} isAnimationActive={false}>
                      {sources.map((x, i) => <Cell key={x.source} fill={colorAt(x.source, i)} />)}
                    </Pie>
                    <Tooltip formatter={(v: number, n: string) => [`${v} (${Math.round((v / totalSrc) * 100)}%)`, n]} contentStyle={{ borderRadius: 10, border: "1px solid var(--line)", background: "var(--surface)", fontSize: 12 }} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <ul className="flex min-w-0 flex-1 flex-col gap-1.5 text-[13px]">
                {sources.map((x, i) => (
                  <li key={x.source} className="flex items-center gap-2">
                    <span className="size-2.5 shrink-0 rounded-sm" style={{ background: colorAt(x.source, i) }} />
                    <Link href={`/contacts?source=${encodeURIComponent(x.source)}&created=month`} className="min-w-0 flex-1 truncate hover:underline">{x.source}</Link>
                    <span className="tnum text-ink-2">{x.count}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </Card>
        <Card className="overflow-hidden">
          <h2 className="px-5 pb-2 pt-4 text-[15px] font-semibold">Top performers — {monthName}</h2>
          {s.reps.length === 0 ? <p className="px-5 py-10 text-center text-sm text-ink-2">No activity this month yet.</p> : (
            <ul className="divide-y divide-line">
              {s.reps.map((r, i) => (
                <li key={r.id} className="flex items-center gap-3 px-5 py-2.5">
                  <span className={cx("w-4 text-[12px] font-semibold tnum", i === 0 ? "text-brand" : "text-ink-3")}>{i + 1}</span>
                  <Avatar name={r.name} color={r.color} size={28} />
                  <span className="min-w-0 flex-1 truncate text-[13.5px] font-medium">{r.name}</span>
                  <span className="text-right text-[12px] text-ink-2 tnum"><strong className="text-ink">{r.enrolments}</strong> enrolled<span className="block">{r.calls} calls{r.revenue ? ` · ${money(r.revenue, true)}` : ""}</span></span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}

/** Lead and revenue targets for the year — shown at the bottom of the dashboard. */
export function TargetWidgets({ s }: { s: SalesSummary }) {
  const money = useMoney();
  const ws = useWorkspace();
  const canForecast = (ws.me.perms.forecasts ?? 0) >= 2;
  const rt = s.revenueTarget;
  const maxRev = Math.max(rt.target ?? 0, rt.achieved, 1) * 1.15;
  return (
      <div className="grid gap-4 lg:grid-cols-[1fr_1.6fr]">
        <Card className="flex flex-col p-5">
          <h2 className="text-[15px] font-semibold">Lead target — {s.year}</h2>
          <div className="flex flex-1 flex-col items-center justify-center pt-2">
            <Gauge value={s.leadTarget.achieved} target={s.leadTarget.target} />
            {s.leadTarget.target ? (
              <p className="text-sm text-ink-2"><strong className="text-ink tnum">{s.leadTarget.achieved}</strong> of {s.leadTarget.target} · {s.leadTarget.achieved >= s.leadTarget.target ? <span className="font-medium text-ok">target met</span> : `${s.leadTarget.target - s.leadTarget.achieved} to go`}</p>
            ) : (
              <p className="text-center text-sm text-ink-2">{s.leadTarget.achieved} leads this year. {canForecast ? <Link href="/forecasts" className="text-brand hover:underline">Set monthly lead forecasts</Link> : "No target set yet."}</p>
            )}
          </div>
        </Card>
        <Card className="flex flex-col p-5">
          <h2 className="text-[15px] font-semibold">Revenue target — {s.year}</h2>
          <div className="flex flex-1 flex-col justify-center gap-3 py-4">
            <div className="relative h-11 rounded-lg bg-surface-2" role="img" aria-label={`Revenue ${money(rt.achieved)}${rt.target ? ` of ${money(rt.target)}` : ""}`}>
              <div className="absolute inset-y-0 left-0 rounded-l-lg bg-brand" style={{ width: `${(rt.achieved / maxRev) * 100}%`, borderTopRightRadius: 4, borderBottomRightRadius: 4 }} />
              {rt.target != null && (
                <div className="absolute -bottom-1 -top-1 w-0.5 bg-ink" style={{ left: `${(rt.target / maxRev) * 100}%` }}>
                  <span className={cx("absolute -top-5 whitespace-nowrap text-[12px] font-medium", rt.target / maxRev > 0.6 ? "right-1" : "left-1")}>Target {money(rt.target, true)}</span>
                </div>
              )}
            </div>
            <div className="flex justify-between text-[13px] text-ink-2">
              <span>Achieved <strong className="text-ink tnum">{money(rt.achieved)}</strong></span>
              {rt.target ? <span>{rt.achieved >= rt.target ? <span className="font-medium text-ok">Exceeded by {money(rt.achieved - rt.target)}</span> : `${money(rt.target - rt.achieved)} to go`}</span>
                : <span>{canForecast ? <Link href="/forecasts" className="text-brand hover:underline">Set revenue forecasts</Link> : "No target set"}</span>}
            </div>
          </div>
        </Card>
      </div>
  );
}
