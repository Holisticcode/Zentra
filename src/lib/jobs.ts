// Background jobs, started once per server process from instrumentation.ts.
import { and, eq, gte, isNotNull, isNull, lte, notInArray, or, sql } from "drizzle-orm";
import { asSystem, db, schema, withTenant } from "@/db";
import { notify } from "./notify";
import { CLOSED_STAGES } from "./constants";
import { todayISO } from "./licence";

const g = globalThis as unknown as { zentraJobs?: boolean };

async function eachCompany(fn: (t: { id: number; publicId: string; name: string }) => Promise<void>) {
  const list = await asSystem(() => db.select({ id: schema.tenants.id, publicId: schema.tenants.publicId, name: schema.tenants.name })
    .from(schema.tenants).where(eq(schema.tenants.status, "active")));
  for (const t of list) {
    try { await withTenant(t.id, () => fn(t), { publicId: t.publicId, name: t.name }); }
    catch (e) { console.error(`[jobs] company ${t.id}:`, e instanceof Error ? e.message : e); }
  }
}

/** Meeting reminders, follow-ups coming due, tasks due today, and timers left running by people who went offline. */
export async function minuteJob() {
  await eachCompany(async () => {
    const now = new Date();
    const E = schema.events, EA = schema.eventAttendees, C = schema.contacts;

    const due = await db.select().from(E).where(and(isNull(E.remindedAt), isNotNull(E.reminderMin),
      sql`${E.startsAt} - make_interval(mins => ${E.reminderMin}) <= now()`, gte(E.startsAt, new Date(now.getTime() - 3600_000))));
    for (const ev of due) {
      const att = await db.select({ m: EA.memberId }).from(EA).where(eq(EA.eventId, ev.id));
      const mins = Math.max(0, Math.round((ev.startsAt.getTime() - now.getTime()) / 60000));
      await notify([ev.createdBy, ...att.map((a) => a.m)], {
        kind: "event", title: mins > 0 ? `${ev.title} in ${mins} min` : `${ev.title} is starting`, body: ev.location, link: `/calendar?date=${ev.startsAt.toISOString().slice(0, 10)}`,
        dedupeKey: `ev:${ev.id}:${ev.startsAt.getTime()}`,
      });
      await db.update(E).set({ remindedAt: now }).where(eq(E.id, ev.id));
    }

    const fus = await db.select({ id: C.id, name: C.fullName, at: C.nextFollowUp, ownerId: C.ownerId, phone: C.phone }).from(C)
      .where(and(isNotNull(C.ownerId), isNotNull(C.nextFollowUp), notInArray(C.stage, CLOSED_STAGES),
        lte(C.nextFollowUp, new Date(now.getTime() + 10 * 60000)), gte(C.nextFollowUp, new Date(now.getTime() - 60 * 60000))))
      .limit(500);
    for (const f of fus) await notify([f.ownerId], {
      kind: "follow_up", title: `Follow up with ${f.name}`, body: f.phone ? `Call ${f.phone}` : null, link: `/follow-ups?contact=${f.id}`,
      dedupeKey: `fu:${f.id}:${f.at!.getTime()}`,
    });

    const hour = Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hour12: false, timeZone: process.env.APP_TIMEZONE || "Australia/Melbourne" }).format(now));
    if (hour >= 9) {
      const T = schema.tasks, TA = schema.taskAssignees, today = todayISO();
      const tasks = await db.select({ id: T.id, title: T.title, due: T.dueDate, memberId: TA.memberId }).from(T).innerJoin(TA, eq(TA.taskId, T.id))
        .where(and(lte(T.dueDate, today), notInArray(T.status, ["done", "closed"])));
      for (const t of tasks) await notify([t.memberId], {
        kind: "task", title: t.due === today ? `Due today: ${t.title}` : `Overdue: ${t.title}`, link: `/tasks?task=${t.id}`, dedupeKey: `due:${t.id}:${today}`,
      });
    }

    const { todoReminders } = await import("./todos");
    await todoReminders();
    const { planReminders } = await import("./planner");
    await planReminders();

    // A timer whose owner hasn't had Zentra open for 30 minutes stops at the time they were last seen.
    await db.execute(sql`
      update zentra_time_entries e set ended_at = greatest(e.started_at, coalesce(a.last_seen_at, e.started_at))
      from (select member_id, max(last_seen_at) as last_seen_at from zentra_attendance group by member_id) a
      where e.ended_at is null and a.member_id = e.member_id and a.last_seen_at < now() - interval '30 minutes'`);
  });
}

export function startJobs() {
  if (g.zentraJobs || process.env.ZENTRA_JOBS === "off") return;
  g.zentraJobs = true;
  let busy = false;
  const tick = async () => {
    if (busy) return;
    busy = true;
    try {
      await minuteJob();
      const { mailJob } = await import("./mail-sync");
      await mailJob();
    } catch (e) { console.error("[jobs]", e); }
    finally { busy = false; }
  };
  setTimeout(tick, 15_000);
  setInterval(tick, 60_000);
  // Scheduled OneDrive backups: checked every hour, run one company at a time, never overlapping.
  let backingUp = false;
  const backups = async () => {
    if (backingUp) return;
    backingUp = true;
    try { const { backupJob } = await import("./backup"); await backupJob(); }
    catch (e) { console.error("[backup]", e); }
    finally { backingUp = false; }
  };
  setTimeout(backups, 5 * 60_000);
  setInterval(backups, 60 * 60_000);
  // Licence billing: the "make the Zentra payment" to-dos, and payments that haven't reached Nexora yet.
  let billing = false;
  const billingJob = async () => {
    if (billing) return;
    billing = true;
    try {
      const { paymentTodos, retryNexora } = await import("./billing");
      await asSystem(async () => { await paymentTodos(); await retryNexora(); });
    } catch (e) { console.error("[billing]", e); }
    finally { billing = false; }
  };
  setTimeout(billingJob, 60_000);
  setInterval(billingJob, 15 * 60_000);
  void or; void isNotNull;
}
