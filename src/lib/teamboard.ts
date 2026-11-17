import { and, eq, gte, inArray, isNull, lte, ne, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { can, type Me } from "./auth";
import { presenceOf, weekStartISO } from "./attendance";
import { todayISO } from "./licence";

const M = schema.teamMembers, A = schema.attendance, T = schema.tasks, TA = schema.taskAssignees, TE = schema.timeEntries, MI = schema.masterItems;

/** One card per person: presence, today's sign-in/out, this week's time, live timer, tasks and planner. */
export async function teamBoard(me: Me) {
  const today = todayISO(), weekStart = weekStartISO();
  const weekEnd = new Date(Date.parse(weekStart + "T00:00:00Z") + 7 * 86400000).toISOString().slice(0, 10);
  // Everyone in the company who can sign in, plus anyone without sign-in who still has open tasks.
  const withTasks = new Set((await db.select({ id: TA.memberId }).from(TA).innerJoin(T, eq(T.id, TA.taskId)).where(sql`${T.status} not in ('done','closed')`)).map((r) => r.id));
  const people = (await db.select().from(M).where(eq(M.active, true)).orderBy(M.name)).filter((p) => p.canLogin || withTasks.has(p.id));
  void me; void can;
  const ids = people.map((p) => p.id);
  if (!ids.length) return { people: [], weekStart };

  const [items, att, running, taskRows, timeWeek, events] = await Promise.all([
    db.select().from(MI).where(inArray(MI.kind, ["designation", "department", "shift"])),
    db.select().from(A).where(and(inArray(A.memberId, ids), gte(A.day, weekStart))),
    db.select({ e: TE, title: T.title }).from(TE).innerJoin(T, eq(T.id, TE.taskId)).where(and(inArray(TE.memberId, ids), isNull(TE.endedAt))),
    db.select({ memberId: TA.memberId, id: T.id, title: T.title, status: T.status, dueDate: T.dueDate, priority: T.priority, closedAt: T.closedAt, projectName: schema.projects.name })
      .from(TA).innerJoin(T, eq(T.id, TA.taskId)).leftJoin(schema.projects, eq(schema.projects.id, T.projectId))
      .where(and(inArray(TA.memberId, ids), sql`(${T.status} <> 'closed' or ${T.closedAt} >= ${weekStart}::date::timestamptz)`)),
    db.select({ memberId: TE.memberId, sec: sql<number>`coalesce(sum(extract(epoch from (coalesce(${TE.endedAt}, now()) - greatest(${TE.startedAt}, ${weekStart}::date::timestamptz)))), 0)::int` })
      .from(TE).where(and(inArray(TE.memberId, ids), sql`coalesce(${TE.endedAt}, now()) >= ${weekStart}::date::timestamptz`)).groupBy(TE.memberId),
    db.select({ id: schema.events.id, title: schema.events.title, startsAt: schema.events.startsAt, createdBy: schema.events.createdBy, memberId: schema.eventAttendees.memberId })
      .from(schema.events).leftJoin(schema.eventAttendees, eq(schema.eventAttendees.eventId, schema.events.id))
      .where(and(gte(schema.events.startsAt, sql`${weekStart}::date::timestamptz` as never), lte(schema.events.startsAt, sql`${weekEnd}::date::timestamptz` as never))),
  ]);
  const name = (id: string | null) => items.find((i) => i.id === id)?.name ?? null;

  return {
    weekStart,
    people: people.map((p) => {
      const days = att.filter((a) => a.memberId === p.id).sort((a, b) => a.day.localeCompare(b.day));
      const t = days.find((d) => d.day === today);
      const shift = items.find((i) => i.id === p.shiftId);
      const sd = shift?.data as { start?: string; grace?: number } | undefined;
      let lateMin: number | null = null;
      if (t && sd?.start) {
        const local = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: process.env.APP_TIMEZONE || "Australia/Melbourne" }).format(t.signedInAt);
        const toMin = (s: string) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3, 5));
        const diff = toMin(local) - toMin(sd.start) - (sd.grace ?? 0);
        lateMin = diff > 0 ? diff : null;
      }
      const lastSeen = days.length ? days[days.length - 1] : null;
      const run = running.find((r) => r.e.memberId === p.id);
      const tasks = taskRows.filter((r) => r.memberId === p.id);
      const open = tasks.filter((r) => r.status !== "closed" && r.status !== "done");
      return {
        id: p.id, name: p.name, color: p.color, email: p.email,
        designation: name(p.designationId), department: name(p.departmentId), shift: shift ? `${shift.name}${sd?.start ? ` (${sd.start}–${(shift.data as { end?: string }).end ?? ""})` : ""}` : null,
        presence: presenceOf(lastSeen?.lastSeenAt, lastSeen?.lastState, !!lastSeen?.signedOutAt),
        lastSeenAt: lastSeen?.lastSeenAt ?? p.lastLoginAt ?? null,
        signedInAt: t?.signedInAt ?? null, signedOutAt: t?.signedOutAt ?? null, lateMin,
        workedWeek: days.reduce((a, d) => a + d.workedSec, 0), awayWeek: days.reduce((a, d) => a + d.awaySec, 0),
        days: days.map((d) => ({ day: d.day, signedInAt: d.signedInAt, signedOutAt: d.signedOutAt, lastSeenAt: d.lastSeenAt, worked: d.workedSec, away: d.awaySec })),
        timer: run ? { taskId: run.e.taskId, title: run.title, startedAt: run.e.startedAt } : null,
        openTasks: open.length,
        overdue: open.filter((r) => r.dueDate && r.dueDate < today).length,
        closedWeek: tasks.filter((r) => r.status === "closed" || r.status === "done").length,
        timeWeek: timeWeek.find((x) => x.memberId === p.id)?.sec ?? 0,
        canLogin: p.canLogin,
        tasks: open.sort((a, b) => (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999")),
        planner: events.filter((e) => e.createdBy === p.id || e.memberId === p.id)
          .filter((e, i, arr) => arr.findIndex((x) => x.id === e.id) === i)
          .sort((a, b) => +a.startsAt - +b.startsAt).slice(0, 4).map((e) => ({ id: e.id, title: e.title, startsAt: e.startsAt })),
      };
    }),
  };
}
export type TeamBoard = Awaited<ReturnType<typeof teamBoard>>;
void ne;
