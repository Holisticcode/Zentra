// Reports: attendance, tasks, leads, calls and follow-ups for a date range. Lead and call numbers follow
// each person's own-records scope automatically (row-level security), so nobody sees more than their role allows.
import { and, eq, gte, inArray, lte, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { can, type Me } from "./auth";
import { HttpError } from "./errors";
import { CLOSED_STAGES } from "./constants";

const A = schema.attendance, M = schema.teamMembers, T = schema.tasks, TA = schema.taskAssignees, TE = schema.timeEntries, C = schema.contacts, CL = schema.calls;
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const tz = () => process.env.APP_TIMEZONE || "Australia/Melbourne";

/** Whose numbers this person may see: everyone (Reports: Everyone's), or only themselves. */
function people(me: Me, who?: string | null) {
  const all = can(me, "reports", 2);
  if (!all) return me.id ? [me.id] : [];
  return who ? [who] : null;   // null = everyone
}

export async function reportPeople(me: Me) {
  const list = await db.select({ id: M.id, name: M.name, color: M.color, canLogin: M.canLogin }).from(M).where(eq(M.active, true)).orderBy(M.name);
  return can(me, "reports", 2) ? list : list.filter((m) => m.id === me.id);
}

export async function attendanceReport(me: Me, from: string, to: string, who?: string | null) {
  if (!ISO.test(from) || !ISO.test(to)) throw new HttpError(400, "Dates must be YYYY-MM-DD.");
  const ids = people(me, who);
  const where = and(gte(A.day, from), lte(A.day, to), ids ? inArray(A.memberId, ids) : undefined);
  const [rows, task] = await Promise.all([
    db.select({ a: A, name: M.name, color: M.color }).from(A).innerJoin(M, eq(M.id, A.memberId)).where(and(where, eq(M.canLogin, true))).orderBy(sql`${A.day} desc`, M.name),
    db.select({ memberId: TE.memberId, day: sql<string>`to_char((${TE.startedAt} at time zone ${tz()})::date, 'YYYY-MM-DD')`, sec: sql<number>`sum(extract(epoch from (coalesce(${TE.endedAt}, now()) - ${TE.startedAt})))::int` })
      .from(TE).where(and(sql`(${TE.startedAt} at time zone ${tz()})::date between ${from}::date and ${to}::date`, ids ? inArray(TE.memberId, ids) : undefined)).groupBy(TE.memberId, sql`2`),
  ]);
  const today = new Date().toLocaleDateString("en-CA", { timeZone: tz() });
  const daily = rows.map(({ a, name, color }) => ({
    day: a.day, memberId: a.memberId, name, color,
    signedInAt: a.signedInAt, signedOutAt: a.signedOutAt ?? (a.day === today ? null : a.lastSeenAt), stillOn: !a.signedOutAt && a.day === today,
    workedSec: a.workedSec, awaySec: a.awaySec,
    taskSec: task.find((t) => t.memberId === a.memberId && t.day === a.day)?.sec ?? 0,
  }));
  const byPerson = [...new Map(daily.map((d) => [d.memberId, d])).values()].map((p) => {
    const mine = daily.filter((d) => d.memberId === p.memberId);
    const worked = mine.reduce((s, d) => s + d.workedSec, 0);
    return { memberId: p.memberId, name: p.name, color: p.color, days: mine.length, workedSec: worked, awaySec: mine.reduce((s, d) => s + d.awaySec, 0), taskSec: mine.reduce((s, d) => s + d.taskSec, 0), avgSec: Math.round(worked / Math.max(1, mine.length)) };
  }).sort((a, b) => b.workedSec - a.workedSec);
  return {
    summary: { days: new Set(daily.map((d) => d.day)).size, workedSec: byPerson.reduce((s, p) => s + p.workedSec, 0), awaySec: byPerson.reduce((s, p) => s + p.awaySec, 0), people: byPerson.length },
    byPerson, daily,
  };
}

export async function tasksReport(me: Me, from: string, to: string, who?: string | null) {
  if (!ISO.test(from) || !ISO.test(to)) throw new HttpError(400, "Dates must be YYYY-MM-DD.");
  const ids = people(me, who);
  const team = await reportPeople(me);
  const rows = await db.select({ t: T, memberId: TA.memberId }).from(T).innerJoin(TA, eq(TA.taskId, T.id))
    .where(ids ? inArray(TA.memberId, ids) : undefined);
  const inRange = (d: Date | null) => !!d && d.toLocaleDateString("en-CA", { timeZone: tz() }) >= from && d.toLocaleDateString("en-CA", { timeZone: tz() }) <= to;
  const today = new Date().toLocaleDateString("en-CA", { timeZone: tz() });
  const time = await db.select({ memberId: TE.memberId, sec: sql<number>`sum(extract(epoch from (coalesce(${TE.endedAt}, now()) - ${TE.startedAt})))::int` }).from(TE)
    .where(and(sql`(${TE.startedAt} at time zone ${tz()})::date between ${from}::date and ${to}::date`, ids ? inArray(TE.memberId, ids) : undefined)).groupBy(TE.memberId);
  const memberIds = [...new Set([...rows.map((r) => r.memberId), ...(ids ?? [])])];
  const byPerson = memberIds.map((mid) => {
    const mine = rows.filter((r) => r.memberId === mid).map((r) => r.t);
    const done = mine.filter((t) => inRange(t.completedAt));
    const taken = done.filter((t) => t.assignedAt).map((t) => (+t.completedAt! - +t.assignedAt!) / 1000);
    const onTime = done.filter((t) => t.dueDate && t.completedAt!.toLocaleDateString("en-CA", { timeZone: tz() }) <= t.dueDate).length;
    const withDue = done.filter((t) => t.dueDate).length;
    const open = mine.filter((t) => !t.completedAt && t.status !== "closed");
    const m = team.find((x) => x.id === mid);
    return {
      memberId: mid, name: m?.name ?? "Former employee", color: m?.color ?? "#64748B",
      assigned: mine.filter((t) => inRange(t.assignedAt)).length, completed: done.length, open: open.length,
      overdue: open.filter((t) => t.dueDate && t.dueDate < today).length,
      avgTakenSec: taken.length ? Math.round(taken.reduce((a, b) => a + b, 0) / taken.length) : null,
      onTimePct: withDue ? Math.round((onTime / withDue) * 100) : null,
      workedSec: time.find((x) => x.memberId === mid)?.sec ?? 0,
    };
  }).sort((a, b) => b.completed - a.completed || a.name.localeCompare(b.name));
  const seen = new Set<string>();
  const completed = rows.filter((r) => inRange(r.t.completedAt) && !seen.has(r.t.id) && seen.add(r.t.id)).map((r) => ({
    id: r.t.id, title: r.t.title, completedAt: r.t.completedAt, dueDate: r.t.dueDate,
    takenSec: r.t.assignedAt ? Math.round((+r.t.completedAt! - +r.t.assignedAt) / 1000) : null,
    late: !!r.t.dueDate && r.t.completedAt!.toLocaleDateString("en-CA", { timeZone: tz() }) > r.t.dueDate,
    people: rows.filter((x) => x.t.id === r.t.id).map((x) => team.find((m) => m.id === x.memberId)?.name ?? "—"),
  })).sort((a, b) => +b.completedAt! - +a.completedAt!);
  return { byPerson, completed };
}

/** Leads created in the range, by source, campaign and owner. */
export async function leadsReport(me: Me, from: string, to: string, who?: string | null) {
  if (!ISO.test(from) || !ISO.test(to)) throw new HttpError(400, "Dates must be YYYY-MM-DD.");
  const ids = people(me, who);
  const where = and(sql`(${C.createdAt} at time zone ${tz()})::date between ${from}::date and ${to}::date`, ids ? inArray(C.ownerId, ids) : undefined);
  const agg = (col: ReturnType<typeof sql>) => db.select({
    key: sql<string>`coalesce(${col}, '—')`, leads: sql<number>`count(*)::int`,
    contacted: sql<number>`count(*) filter (where ${C.callAttempts} > 0 or ${C.recentContactAt} is not null)::int`,
    enrolled: sql<number>`count(*) filter (where ${C.stage} = 'Enrolled')::int`,
    lost: sql<number>`count(*) filter (where ${C.stage} = 'Not interested')::int`,
  }).from(C).leftJoin(M, eq(M.id, C.ownerId)).where(where).groupBy(sql`1`).orderBy(sql`2 desc`);
  const [bySource, byCampaign, byOwner, byStage] = await Promise.all([
    agg(sql`${C.source}`), agg(sql`${C.adCampaign}`), agg(sql`${M.name}`),
    db.select({ key: C.stage, n: sql<number>`count(*)::int` }).from(C).where(where).groupBy(C.stage).orderBy(sql`2 desc`),
  ]);
  return { bySource, byCampaign, byOwner, byStage };
}

export async function callsReport(me: Me, from: string, to: string, who?: string | null) {
  if (!ISO.test(from) || !ISO.test(to)) throw new HttpError(400, "Dates must be YYYY-MM-DD.");
  const ids = people(me, who);
  const where = and(sql`(${CL.startedAt} at time zone ${tz()})::date between ${from}::date and ${to}::date`, ids ? inArray(CL.memberId, ids) : undefined);
  const byPerson = await db.select({
    key: sql<string>`coalesce(${M.name}, 'Not assigned')`, calls: sql<number>`count(*)::int`,
    connected: sql<number>`count(*) filter (where ${CL.durationSec} > 0)::int`,
    talkSec: sql<number>`coalesce(sum(${CL.durationSec}), 0)::int`, avgSec: sql<number>`coalesce(avg(nullif(${CL.durationSec}, 0)), 0)::int`,
  }).from(CL).leftJoin(M, eq(M.id, CL.memberId)).where(where).groupBy(sql`1`).orderBy(sql`2 desc`);
  const byDay = await db.select({ day: sql<string>`to_char((${CL.startedAt} at time zone ${tz()})::date, 'YYYY-MM-DD')`, calls: sql<number>`count(*)::int` })
    .from(CL).where(where).groupBy(sql`1`).orderBy(sql`1`);
  return { byPerson, byDay };
}

/** Follow-up discipline per owner, as of now. */
export async function followupsReport(me: Me, who?: string | null) {
  const ids = people(me, who);
  const open = sql`${C.stage} not in (${sql.join(CLOSED_STAGES.map((s) => sql`${s}`), sql`, `)})`;
  return db.select({
    key: sql<string>`coalesce(${M.name}, 'Not assigned')`,
    open: sql<number>`count(*)::int`,
    dueToday: sql<number>`count(*) filter (where (${C.nextFollowUp} at time zone ${tz()})::date = (now() at time zone ${tz()})::date)::int`,
    overdue: sql<number>`count(*) filter (where ${C.nextFollowUp} < now() and (${C.nextFollowUp} at time zone ${tz()})::date < (now() at time zone ${tz()})::date)::int`,
    noFollowUp: sql<number>`count(*) filter (where ${C.nextFollowUp} is null)::int`,
    neverCalled: sql<number>`count(*) filter (where ${C.callAttempts} = 0 and ${C.recentContactAt} is null)::int`,
  }).from(C).leftJoin(M, eq(M.id, C.ownerId)).where(and(open, ids ? inArray(C.ownerId, ids) : undefined)).groupBy(sql`1`).orderBy(sql`2 desc`);
}
