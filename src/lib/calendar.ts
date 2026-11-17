import { and, eq, exists, gte, inArray, isNotNull, lte, notInArray, or, sql, type SQL } from "drizzle-orm";
import { db, schema } from "@/db";
import { can, type Me } from "./auth";
import { HttpError } from "./errors";
import { notify } from "./notify";
import { listTasks } from "./tasks";
import { CLOSED_STAGES } from "./constants";

const E = schema.events, EA = schema.eventAttendees, C = schema.contacts;

function eventScope(me: Me): SQL | undefined {
  if (can(me, "calendar", 2)) return undefined;
  return or(eq(E.createdBy, me.id ?? ""), sql`exists (select 1 from zentra_event_attendees a where a.event_id = zentra_events.id and a.member_id = ${me.id ?? ""})`);
}

export type CalItem = {
  id: string; kind: "event" | "follow_up" | "task"; type: string; title: string; start: string; end: string; allDay: boolean;
  contactId?: string | null; contactName?: string | null; memberIds: string[]; location?: string | null; description?: string | null;
  reminderMin?: number | null; taskStatus?: string; priority?: string;
};

/** Everything that belongs on the calendar between two dates: meetings, lead follow-ups and task due dates. */
export async function calendarItems(me: Me, from: Date, to: Date, who?: string) {
  const conds: (SQL | undefined)[] = [eventScope(me), sql`${E.startsAt} < ${to.toISOString()}`, sql`${E.endsAt} >= ${from.toISOString()}`];
  if (who) conds.push(or(eq(E.createdBy, who), sql`exists (select 1 from zentra_event_attendees a where a.event_id = zentra_events.id and a.member_id = ${who})`));
  const evs = await db.select({ e: E, contactName: C.fullName }).from(E).leftJoin(C, eq(C.id, E.contactId)).where(and(...conds));
  const att = evs.length ? await db.select().from(EA).where(inArray(EA.eventId, evs.map((x) => x.e.id))) : [];
  const items: CalItem[] = evs.map(({ e, contactName }) => ({
    id: e.id, kind: "event", type: e.type, title: e.title, start: e.startsAt.toISOString(), end: e.endsAt.toISOString(), allDay: e.allDay,
    contactId: e.contactId, contactName, location: e.location, description: e.description, reminderMin: e.reminderMin,
    memberIds: [...new Set([e.createdBy, ...att.filter((a) => a.eventId === e.id).map((a) => a.memberId)].filter((x): x is string => !!x))],
  }));

  if (can(me, "leads")) {
    const owner = who ?? (can(me, "calendar", 2) ? undefined : me.id ?? "");
    const fus = await db.select({ id: C.id, name: C.fullName, at: C.nextFollowUp, ownerId: C.ownerId, stage: C.stage }).from(C)
      .where(and(isNotNull(C.nextFollowUp), gte(C.nextFollowUp, from), lte(C.nextFollowUp, to), notInArray(C.stage, CLOSED_STAGES), owner ? eq(C.ownerId, owner) : undefined))
      .limit(500);
    for (const f of fus) items.push({
      id: `fu-${f.id}`, kind: "follow_up", type: "follow_up", title: `Follow up: ${f.name}`, start: f.at!.toISOString(),
      end: new Date(f.at!.getTime() + 15 * 60000).toISOString(), allDay: false, contactId: f.id, contactName: f.name, memberIds: f.ownerId ? [f.ownerId] : [],
      description: f.stage,
    });
  }
  if (can(me, "tasks")) {
    const ts = await listTasks(me, { from: from.toISOString().slice(0, 10), to: to.toISOString().slice(0, 10), assignee: who });
    for (const t of ts) if (t.dueDate) items.push({
      id: `task-${t.id}`, kind: "task", type: "task", title: t.title, start: t.dueDate + "T00:00:00", end: t.dueDate + "T23:59:59", allDay: true,
      memberIds: t.assigneeIds, taskStatus: t.status, priority: t.priority,
    });
  }
  return items.sort((a, b) => a.start.localeCompare(b.start));
}

export async function saveEvent(me: Me, b: Record<string, unknown>, id?: string) {
  const title = String(b.title ?? "").trim();
  if (!title) throw new HttpError(400, "Give the event a title.");
  const startsAt = new Date(String(b.start)), endsAt = new Date(String(b.end ?? b.start));
  if (isNaN(startsAt.getTime()) || isNaN(endsAt.getTime())) throw new HttpError(400, "Pick a start and end time.");
  if (endsAt < startsAt) throw new HttpError(400, "The event ends before it starts.");
  const type = ["meeting", "call", "follow_up", "reminder", "other"].includes(String(b.type)) ? String(b.type) : "meeting";
  const data = {
    title, type, startsAt, endsAt, allDay: Boolean(b.allDay), location: (b.location as string) || null, description: (b.description as string) || null,
    contactId: (b.contactId as string) || null, reminderMin: b.reminderMin === null || b.reminderMin === "" ? null : Number(b.reminderMin ?? 15), remindedAt: null,
  };
  let before: typeof E.$inferSelect | undefined;
  if (id) {
    [before] = await db.select().from(E).where(and(eq(E.id, id), eventScope(me)));
    if (!before) throw new HttpError(404, "Event not found");
    if (!can(me, "calendar", 2) && before.createdBy !== me.id) throw new HttpError(403, "Only the organiser can change this event.");
  }
  const [ev] = id ? await db.update(E).set(data).where(eq(E.id, id)).returning() : await db.insert(E).values({ ...data, createdBy: me.id }).returning();
  const prev = id ? (await db.select().from(EA).where(eq(EA.eventId, ev.id))).map((a) => a.memberId) : [];
  const next = Array.isArray(b.memberIds) ? [...new Set(b.memberIds.map(String))].filter((x) => x !== ev.createdBy) : prev;
  if (Array.isArray(b.memberIds)) {
    await db.delete(EA).where(eq(EA.eventId, ev.id));
    if (next.length) await db.insert(EA).values(next.map((memberId) => ({ eventId: ev.id, memberId })));
  }
  const when = startsAt.toLocaleString("en-AU", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: process.env.APP_TIMEZONE });
  await notify(next.filter((x) => !prev.includes(x) && x !== me.id), { kind: "event", title: `${me.name} invited you: ${title}`, body: when, link: `/calendar?date=${startsAt.toISOString().slice(0, 10)}` });
  if (type === "follow_up" && data.contactId) await db.update(C).set({ nextFollowUp: startsAt }).where(eq(C.id, data.contactId));
  return ev;
}

export async function deleteEvent(me: Me, id: string) {
  const [ev] = await db.select().from(E).where(and(eq(E.id, id), eventScope(me)));
  if (!ev) return;
  if (!can(me, "calendar", 2) && ev.createdBy !== me.id) throw new HttpError(403, "Only the organiser can delete this event.");
  await db.delete(E).where(eq(E.id, id));
}
