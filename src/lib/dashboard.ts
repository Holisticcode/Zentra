import { and, asc, count, eq, gte, isNotNull, lt, lte, notInArray, sql, type SQL } from "drizzle-orm";
import { db, schema } from "@/db";
import { CLOSED_STAGES, STAGE_KEYS } from "./constants";
import { endOfDay, startOfDay, startOfMonth, startOfWeek } from "./contact-query";

const C = schema.contacts;

export async function getDashboard(rangeDays: number | null) {
  const since = rangeDays ? new Date(Date.now() - rangeDays * 86400000) : null;
  const inRange: SQL | undefined = since ? gte(C.createdAt, since) : undefined;
  const open = notInArray(C.stage, CLOSED_STAGES);
  const n = async (where?: SQL) => (await db.select({ n: count() }).from(C).where(where))[0].n;
  const thirty = startOfDay(new Date(Date.now() - 29 * 86400000));

  const [byStage, byOutcome, bySource, total, notCalled, enrolledMonth, newWeek, inFollowUp, dueToday, overdue, owners, daily, dueList] =
    await Promise.all([
      db.select({ stage: C.stage, n: count() }).from(C).where(inRange).groupBy(C.stage),
      db.select({ outcome: C.outcomeReason, n: count() }).from(C).where(and(inRange, isNotNull(C.outcomeReason))).groupBy(C.outcomeReason),
      db.select({ source: C.source, n: count() }).from(C).where(inRange).groupBy(C.source),
      n(inRange),
      n(and(eq(C.stage, "New"), eq(C.callAttempts, 0))),
      n(and(eq(C.stage, "Enrolled"), gte(C.stageUpdatedAt, startOfMonth()))),
      n(gte(C.createdAt, startOfWeek())),
      n(and(open, isNotNull(C.nextFollowUp))),
      n(and(open, gte(C.nextFollowUp, startOfDay()), lte(C.nextFollowUp, endOfDay()))),
      n(and(open, lt(C.nextFollowUp, startOfDay()))),
      db
        .select({
          id: schema.teamMembers.id, name: schema.teamMembers.name, color: schema.teamMembers.color,
          leads: sql<number>`count(${C.id})::int`,
          enrolled: sql<number>`count(${C.id}) filter (where ${C.stage} = 'Enrolled')::int`,
          calls: sql<number>`coalesce(sum(${C.callAttempts}), 0)::int`,
        })
        .from(schema.teamMembers)
        .leftJoin(C, and(eq(C.ownerId, schema.teamMembers.id), inRange))
        .where(eq(schema.teamMembers.active, true))
        .groupBy(schema.teamMembers.id),
      db
        .select({ day: sql<string>`to_char(date_trunc('day', ${C.createdAt}), 'YYYY-MM-DD')`, source: C.source, n: count() })
        .from(C)
        .where(gte(C.createdAt, thirty))
        .groupBy(sql`1`, C.source),
      db.query.contacts.findMany({
        where: and(open, lte(C.nextFollowUp, endOfDay())),
        orderBy: asc(C.nextFollowUp),
        limit: 7,
        columns: { id: true, fullName: true, stage: true, nextFollowUp: true, callAttempts: true, phone: true, source: true },
      }),
    ]);

  const days: { date: string; label: string; Meta: number; Google: number; Other: number }[] = [];
  for (let i = 29; i >= 0; i--) {
    const d = startOfDay(new Date(Date.now() - i * 86400000));
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    days.push({ date: key, label: d.toLocaleDateString("en-AU", { day: "numeric", month: "short" }), Meta: 0, Google: 0, Other: 0 });
  }
  for (const r of daily) {
    const day = days.find((d) => d.date === r.day);
    if (!day) continue;
    if (r.source === "Meta") day.Meta += r.n; else if (r.source === "Google") day.Google += r.n; else day.Other += r.n;
  }

  const stageCount = (k: string) => byStage.find((s) => s.stage === k)?.n ?? 0;
  const enrolled = stageCount("Enrolled");
  const closed = enrolled + stageCount("Not interested");

  return {
    total,
    kpis: { notCalled, enrolledMonth, newWeek, inFollowUp, dueToday, overdue, conversion: closed ? enrolled / closed : 0, enrolled },
    stages: STAGE_KEYS.map((k) => ({ stage: k, count: stageCount(k) })),
    // Every recorded outcome, including ones added under Master data → Lead outcomes.
    outcomes: byOutcome.filter((o): o is { outcome: string; n: number } => !!o.outcome && o.n > 0).map((o) => ({ outcome: o.outcome, count: o.n })),
    sources: bySource.map((s) => ({ source: s.source, count: s.n })).sort((a, b) => b.count - a.count),
    daily: days,
    owners: owners.sort((a, b) => b.enrolled - a.enrolled || b.leads - a.leads),
    dueList,
  };
}
export type DashboardData = Awaited<ReturnType<typeof getDashboard>>;
