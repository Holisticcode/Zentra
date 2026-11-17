// Sales analytics: dashboard targets, forecasts vs achieved, insights and campaigns.
// All queries run inside withTenant, so company isolation and "own leads" scope apply automatically.
import { and, eq, gte, inArray, lt, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { todayISO } from "./licence";

const C = schema.contacts, R = schema.revenue, CL = schema.calls, TG = schema.targets, M = schema.teamMembers;

export const monthKey = (d = todayISO()) => d.slice(0, 7);
export function monthBounds(period: string) {
  const [y, m] = period.split("-").map(Number);
  const tz = process.env.APP_TIMEZONE || "Australia/Melbourne";
  // Local midnight on the 1st, as an instant (via the database's time zone, which is the business zone).
  return { startLocal: `${period}-01`, endLocal: `${m === 12 ? y + 1 : y}-${String(m === 12 ? 1 : m + 1).padStart(2, "0")}-01`, tz };
}
export function shiftMonth(period: string, by: number) {
  const [y, m] = period.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + by, 1));
  return d.toISOString().slice(0, 7);
}
const ts = (localDate: string) => sql`${localDate}::date::timestamptz`; // database time zone = business zone
const num = (v: unknown) => Number(v ?? 0) || 0;

/** Actual numbers for a month, per person. */
async function achievedByMember(period: string) {
  const { startLocal, endLocal } = monthBounds(period);
  const [leads, enrol, rev, calls] = await Promise.all([
    db.select({ m: C.ownerId, n: sql<number>`count(*)::int` }).from(C).where(and(gte(C.createdAt, ts(startLocal) as never), lt(C.createdAt, ts(endLocal) as never))).groupBy(C.ownerId),
    db.select({ m: C.ownerId, n: sql<number>`count(*)::int` }).from(C).where(and(eq(C.stage, "Enrolled"), gte(C.stageUpdatedAt, ts(startLocal) as never), lt(C.stageUpdatedAt, ts(endLocal) as never))).groupBy(C.ownerId),
    db.select({ m: R.memberId, n: sql<string>`sum(${R.amount})` }).from(R).where(and(gte(R.receivedOn, startLocal), lt(R.receivedOn, endLocal))).groupBy(R.memberId),
    db.select({ m: CL.memberId, n: sql<number>`count(*)::int` }).from(CL).where(and(gte(CL.startedAt, ts(startLocal) as never), lt(CL.startedAt, ts(endLocal) as never))).groupBy(CL.memberId),
  ]);
  const by: Record<string, Map<string | null, number>> = {
    leads: new Map(leads.map((r) => [r.m, num(r.n)])), enrolments: new Map(enrol.map((r) => [r.m, num(r.n)])),
    revenue: new Map(rev.map((r) => [r.m, num(r.n)])), calls: new Map(calls.map((r) => [r.m, num(r.n)])),
  };
  return by;
}

export const METRICS = [
  { key: "leads", label: "Leads", money: false },
  { key: "enrolments", label: "Enrolments", money: false },
  { key: "revenue", label: "Revenue", money: true },
  { key: "calls", label: "Calls", money: false },
] as const;

/** Forecast (target) vs achieved for one month: company, each department and each person. */
export async function forecastReport(period: string) {
  const [targets, achieved, people, depts] = await Promise.all([
    db.select().from(TG).where(eq(TG.period, period)),
    achievedByMember(period),
    db.select({ id: M.id, name: M.name, color: M.color, departmentId: M.departmentId }).from(M).orderBy(M.name),
    db.select().from(schema.masterItems).where(eq(schema.masterItems.kind, "department")).orderBy(schema.masterItems.sort),
  ]);
  const target = (metric: string, scope: string, scopeId = "") => {
    const t = targets.find((x) => x.metric === metric && x.scope === scope && x.scopeId === scopeId);
    return t ? num(t.value) : null;
  };
  const sumFor = (metric: string, ids: (string | null)[] | null) => {
    let s = 0;
    for (const [k, v] of achieved[metric]) if (ids === null || ids.includes(k)) s += v;
    return s;
  };
  const row = (scope: string, scopeId: string, label: string, ids: (string | null)[] | null, extra: Record<string, unknown> = {}) => ({
    scope, scopeId, label, ...extra,
    metrics: Object.fromEntries(METRICS.map((m) => [m.key, { target: target(m.key, scope, scopeId), achieved: sumFor(m.key, ids) }])),
  });
  return {
    period,
    rows: [
      row("company", "", "Whole company", null),
      ...depts.map((d) => row("department", d.id, d.name, people.filter((p) => p.departmentId === d.id).map((p) => p.id))),
      ...people.map((p) => row("member", p.id, p.name, [p.id], { color: p.color, departmentId: p.departmentId })),
    ],
  };
}
export type ForecastReport = Awaited<ReturnType<typeof forecastReport>>;

/** Zoho-style dashboard widgets. */
export async function salesSummary() {
  const month = monthKey();
  const year = month.slice(0, 4);
  const { startLocal: mStart, endLocal: mEnd } = monthBounds(month);
  const yStart = `${year}-01-01`, yEnd = `${Number(year) + 1}-01-01`;

  const count = async (where: ReturnType<typeof and>) => num((await db.select({ n: sql<number>`count(*)::int` }).from(C).where(where))[0]?.n);
  const revSum = async (from: string, to: string) => num((await db.select({ n: sql<string>`coalesce(sum(${R.amount}),0)` }).from(R).where(and(gte(R.receivedOn, from), lt(R.receivedOn, to))))[0]?.n);

  const months = [shiftMonth(month, -2), shiftMonth(month, -1), month];
  const [leadsMonth, enrolledMonth, openPipeline, revenueMonth, leadsYear, revenueYear, yearTargets, bySource, last3, reps] = await Promise.all([
    count(and(gte(C.createdAt, ts(mStart) as never), lt(C.createdAt, ts(mEnd) as never))),
    count(and(eq(C.stage, "Enrolled"), gte(C.stageUpdatedAt, ts(mStart) as never), lt(C.stageUpdatedAt, ts(mEnd) as never))),
    count(sql`${C.stage} not in ('Enrolled', 'Not interested')`),
    revSum(mStart, mEnd),
    count(and(gte(C.createdAt, ts(yStart) as never), lt(C.createdAt, ts(yEnd) as never))),
    revSum(yStart, yEnd),
    db.select({ metric: TG.metric, v: sql<string>`sum(${TG.value})` }).from(TG).where(and(eq(TG.scope, "company"), sql`${TG.period} like ${year + "-%"}`)).groupBy(TG.metric),
    db.select({ source: C.source, n: sql<number>`count(*)::int` }).from(C).where(and(gte(C.createdAt, ts(mStart) as never), lt(C.createdAt, ts(mEnd) as never))).groupBy(C.source),
    Promise.all(months.map(async (p) => {
      const b = monthBounds(p);
      const inMonth = and(gte(C.createdAt, ts(b.startLocal) as never), lt(C.createdAt, ts(b.endLocal) as never));
      const [leads, contacted, enrolled, revenue, calls] = await Promise.all([
        count(inMonth), count(and(inMonth, sql`${C.stage} <> 'New'`)),
        count(and(eq(C.stage, "Enrolled"), gte(C.stageUpdatedAt, ts(b.startLocal) as never), lt(C.stageUpdatedAt, ts(b.endLocal) as never))),
        revSum(b.startLocal, b.endLocal),
        num((await db.select({ n: sql<number>`count(*)::int` }).from(CL).where(and(gte(CL.startedAt, ts(b.startLocal) as never), lt(CL.startedAt, ts(b.endLocal) as never))))[0]?.n),
      ]);
      return { period: p, leads, contacted, enrolled, revenue, calls };
    })),
    achievedByMember(month),
  ]);
  const people = await db.select({ id: M.id, name: M.name, color: M.color }).from(M);
  const repRows = people.map((p) => ({
    ...p, leads: reps.leads.get(p.id) ?? 0, enrolments: reps.enrolments.get(p.id) ?? 0, revenue: reps.revenue.get(p.id) ?? 0, calls: reps.calls.get(p.id) ?? 0,
  })).filter((r) => r.leads + r.enrolments + r.revenue + r.calls > 0)
    .sort((a, b) => b.enrolments - a.enrolments || b.revenue - a.revenue || b.calls - a.calls).slice(0, 6);
  const yt = (m: string) => { const t = yearTargets.find((x) => x.metric === m); return t ? num(t.v) : null; };

  return {
    month, year,
    tiles: { leadsMonth, revenueMonth, openPipeline, enrolledMonth },
    leadTarget: { target: yt("leads"), achieved: leadsYear },
    revenueTarget: { target: yt("revenue"), achieved: revenueYear },
    last3, bySource: bySource.map((s) => ({ source: s.source, count: s.n })).sort((a, b) => b.count - a.count),
    reps: repRows,
  };
}
export type SalesSummary = Awaited<ReturnType<typeof salesSummary>>;

/** Deeper analysis for the Insights page. */
export async function insights() {
  const month = monthKey();
  const { startLocal, endLocal } = monthBounds(month);
  const today = todayISO();
  const dayOfMonth = Number(today.slice(8, 10));
  const daysInMonth = new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0).getDate();

  const q = <T,>(s: ReturnType<typeof sql>) => db.execute<T & Record<string, unknown>>(s).then((r) => r.rows);
  const [funnel, speed, callsToEnrol, lostTrend, sourceQuality, heat, stale, monthNow, campaignsMini] = await Promise.all([
    q<{ stage: string; n: number }>(sql`select stage, count(*)::int n from zentra_contacts where created_at >= now() - interval '90 days' group by stage`),
    q<{ avg_min: number | null; median_min: number | null; within_hour: number; total: number }>(sql`
      with first_call as (
        select c.id, c.created_at, (select min(a.created_at) from zentra_activities a where a.contact_id = c.id and a.type = 'call') as fc
        from zentra_contacts c where c.created_at >= now() - interval '30 days')
      select round(avg(extract(epoch from fc - created_at)) / 60)::int avg_min,
             round(percentile_cont(0.5) within group (order by extract(epoch from fc - created_at)) / 60)::int median_min,
             count(*) filter (where fc - created_at <= interval '1 hour')::int within_hour, count(*)::int total
      from first_call where fc is not null`),
    q<{ avg: number | null }>(sql`select round(avg(call_attempts)::numeric, 1)::float avg from zentra_contacts where stage = 'Enrolled' and stage_updated_at >= now() - interval '90 days'`),
    q<{ period: string; reason: string; n: number }>(sql`
      select to_char(date_trunc('month', stage_updated_at), 'YYYY-MM') period, coalesce(outcome_reason, 'No reason') reason, count(*)::int n
      from zentra_contacts where stage = 'Not interested' and stage_updated_at >= date_trunc('month', now()) - interval '5 months'
      group by 1, 2 order by 1`),
    q<{ source: string; leads: number; enrolled: number; lost: number }>(sql`
      select coalesce(nullif(enquiry_source, ''), source) source, count(*)::int leads,
        count(*) filter (where stage = 'Enrolled')::int enrolled, count(*) filter (where stage = 'Not interested')::int lost
      from zentra_contacts where created_at >= now() - interval '90 days' group by 1 order by 2 desc limit 12`),
    q<{ dow: number; hour: number; n: number }>(sql`
      select extract(isodow from created_at)::int as dow, extract(hour from created_at)::int as hour, count(*)::int as n
      from zentra_contacts where created_at >= now() - interval '90 days' group by 1, 2`),
    q<{ n: number }>(sql`select count(*)::int n from zentra_contacts where stage not in ('Enrolled','Not interested') and coalesce(recent_contact_at, created_at) < now() - interval '7 days'`),
    q<{ leads: number; enrolled: number }>(sql`
      select count(*) filter (where created_at >= ${startLocal}::date::timestamptz and created_at < ${endLocal}::date::timestamptz)::int leads,
             count(*) filter (where stage = 'Enrolled' and stage_updated_at >= ${startLocal}::date::timestamptz and stage_updated_at < ${endLocal}::date::timestamptz)::int enrolled
      from zentra_contacts`),
    campaignBreakdown(shiftMonth(month, -2), month),
  ]);
  const pace = (n: number) => Math.round((n / Math.max(1, dayOfMonth)) * daysInMonth);
  return {
    month, dayOfMonth, daysInMonth,
    funnel, speed: speed[0] ?? null, callsToEnrol: callsToEnrol[0]?.avg ?? null, lostTrend, sourceQuality, heat,
    stale: stale[0]?.n ?? 0,
    projection: { leads: monthNow[0]?.leads ?? 0, enrolled: monthNow[0]?.enrolled ?? 0, projectedLeads: pace(monthNow[0]?.leads ?? 0), projectedEnrolled: pace(monthNow[0]?.enrolled ?? 0) },
    topCampaigns: campaignsMini.rows.slice(0, 5),
  };
}
export type Insights = Awaited<ReturnType<typeof insights>>;

/** Leads, conversion, revenue and spend per campaign (with ad set / ad drill-down) for a range of months. */
export async function campaignBreakdown(fromPeriod: string, toPeriod: string) {
  const from = monthBounds(fromPeriod).startLocal, to = monthBounds(toPeriod).endLocal;
  const rows = await db.execute<{ campaign: string; ad_set: string | null; ad_name: string | null; source: string; leads: number; contacted: number; interested: number; enrolled: number; lost: number; revenue: string }>(sql`
    select coalesce(nullif(c.ad_campaign, ''), '(No campaign)') campaign, c.ad_set, c.ad_name, c.source,
      count(*)::int leads,
      count(*) filter (where c.stage <> 'New')::int contacted,
      count(*) filter (where c.stage in ('Interested', 'Qualified'))::int interested,
      count(*) filter (where c.stage = 'Enrolled')::int enrolled,
      count(*) filter (where c.stage = 'Not interested')::int lost,
      coalesce(sum((select sum(r.amount) from zentra_revenue r where r.contact_id = c.id)), 0)::text revenue
    from zentra_contacts c
    where c.created_at >= ${from}::date::timestamptz and c.created_at < ${to}::date::timestamptz
    group by 1, 2, 3, 4`);
  const spend = await db.select().from(schema.campaignSpend).where(and(gte(schema.campaignSpend.period, fromPeriod), sql`${schema.campaignSpend.period} <= ${toPeriod}`));
  type Agg = { campaign: string; sources: string[]; leads: number; contacted: number; interested: number; enrolled: number; lost: number; revenue: number; spend: number; children: Omit<Agg, "children" | "sources" | "spend">[] };
  const map = new Map<string, Agg>();
  for (const r of rows.rows) {
    const a = map.get(r.campaign) ?? { campaign: r.campaign, sources: [], leads: 0, contacted: 0, interested: 0, enrolled: 0, lost: 0, revenue: 0, spend: 0, children: [] };
    if (!a.sources.includes(r.source)) a.sources.push(r.source);
    for (const k of ["leads", "contacted", "interested", "enrolled", "lost"] as const) a[k] += r[k];
    a.revenue += num(r.revenue);
    const label = [r.ad_set, r.ad_name].filter(Boolean).join(" · ") || "(No ad details)";
    const child = a.children.find((c) => c.campaign === label);
    if (child) { for (const k of ["leads", "contacted", "interested", "enrolled", "lost"] as const) child[k] += r[k]; child.revenue += num(r.revenue); }
    else a.children.push({ campaign: label, leads: r.leads, contacted: r.contacted, interested: r.interested, enrolled: r.enrolled, lost: r.lost, revenue: num(r.revenue) });
    map.set(r.campaign, a);
  }
  for (const s of spend) {
    const a = [...map.values()].find((x) => x.campaign.toLowerCase() === s.campaign.toLowerCase());
    if (a) a.spend += num(s.amount);
    else map.set(s.campaign, { campaign: s.campaign, sources: [], leads: 0, contacted: 0, interested: 0, enrolled: 0, lost: 0, revenue: 0, spend: num(s.amount), children: [] });
  }
  const list = [...map.values()].map((a) => ({ ...a, children: a.children.sort((x, y) => y.leads - x.leads) })).sort((a, b) => b.leads - a.leads);
  return { from: fromPeriod, to: toPeriod, rows: list, spendRows: spend };
}
export type CampaignData = Awaited<ReturnType<typeof campaignBreakdown>>;
void inArray;
