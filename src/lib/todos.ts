// To-do list: quick personal to-dos (and to-dos given to a colleague), merged with Tasks assigned to you.
import { and, desc, eq, inArray, isNull, lte, or, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { can, type Me } from "./auth";
import { HttpError } from "./errors";
import { notify } from "./notify";
import { notesHidden, updateTask } from "./tasks";

const D = schema.todos, T = schema.tasks, TA = schema.taskAssignees, M = schema.teamMembers;

export type TodoRow = {
  id: string; source: "todo" | "task"; title: string;
  memberIds: string[];            // pending with / assigned to
  createdBy: string | null; dueDate: string | null; remarks: string | null;
  critical: boolean; priority: string; status: "open" | "done";
  remindAt: string | null; createdAt: string;
};

/**
 * `who`: "me" (default) = my to-dos, to-dos I gave others, and tasks assigned to me;
 * "all" = everyone's (needs Everyone's lists); a member id = that person's list.
 */
export async function listTodos(me: Me, who = "me"): Promise<TodoRow[]> {
  if (!me.id) return [];
  const all = can(me, "todo", 2);
  if (who !== "me" && !all) who = "me";
  const target = who === "me" ? me.id : who === "all" ? null : who;

  const todos = await db.select().from(D)
    .where(target ? (who === "me" ? or(eq(D.memberId, me.id), eq(D.createdBy, me.id)) : eq(D.memberId, target)) : undefined)
    .orderBy(sql`${D.dueDate} asc nulls last`, desc(D.createdAt)).limit(2000);

  // Tasks: those assigned to the person (or everyone's open tasks for "all").
  const taskConds = [sql`${T.status} <> 'closed'`];
  if (target) taskConds.push(sql`exists (select 1 from zentra_task_assignees a where a.task_id = zentra_tasks.id and a.member_id = ${target})`);
  const tasks = await db.select({
    t: T, lastNote: sql<string | null>`(select c.body from zentra_task_comments c where c.task_id = zentra_tasks.id order by c.created_at desc limit 1)`,
  }).from(T).where(and(...taskConds)).orderBy(sql`${T.dueDate} asc nulls last`).limit(2000);
  const people = tasks.length ? await db.select().from(TA).where(inArray(TA.taskId, tasks.map((x) => x.t.id))) : [];

  return [
    ...todos.map((d): TodoRow => ({
      id: d.id, source: "todo", title: d.title, memberIds: [d.memberId], createdBy: d.createdBy, dueDate: d.dueDate, remarks: d.remarks,
      critical: d.critical, priority: d.critical ? "critical" : "normal", status: d.status as "open" | "done",
      remindAt: d.remindAt?.toISOString() ?? null, createdAt: d.createdAt.toISOString(),
    })),
    ...tasks.map(({ t, lastNote }): TodoRow => ({
      id: t.id, source: "task", title: t.title, memberIds: people.filter((p) => p.taskId === t.id).map((p) => p.memberId), createdBy: t.createdBy,
      dueDate: t.dueDate, remarks: notesHidden(me, t) ? null : lastNote, critical: t.priority === "urgent", priority: t.priority,
      status: t.status === "done" ? "done" : "open", remindAt: null, createdAt: t.createdAt.toISOString(),
    })),
  ];
}

function clean(b: Record<string, unknown>) {
  const d: Partial<typeof D.$inferInsert> = {};
  if ("title" in b) { const t = String(b.title ?? "").trim(); if (!t) throw new HttpError(400, "Say what needs to be done."); d.title = t.slice(0, 300); }
  if ("dueDate" in b) { const v = (b.dueDate as string) || null; if (v && !/^\d{4}-\d{2}-\d{2}$/.test(v)) throw new HttpError(400, "Dates must be YYYY-MM-DD."); d.dueDate = v; }
  if ("remarks" in b) d.remarks = String(b.remarks ?? "").trim().slice(0, 2000) || null;
  if ("critical" in b) d.critical = !!b.critical;
  if ("status" in b) { const s = b.status === "done" ? "done" : "open"; d.status = s; d.doneAt = s === "done" ? new Date() : null; }
  if ("remindAt" in b) {
    const v = b.remindAt ? new Date(String(b.remindAt)) : null;
    if (v && isNaN(v.getTime())) throw new HttpError(400, "That reminder time isn't valid.");
    d.remindAt = v; d.remindedAt = null;
  }
  return d;
}

async function checkMember(id: string) {
  const [m] = await db.select({ id: M.id }).from(M).where(eq(M.id, id));
  if (!m) throw new HttpError(400, "Pick someone from your team.");
}

export async function createTodo(me: Me, b: Record<string, unknown>) {
  if (!me.id) throw new HttpError(403, "Support sessions can't add to-dos.");
  const memberId = (b.memberId as string) || me.id;
  await checkMember(memberId);
  const [d] = await db.insert(D).values({ ...clean({ title: b.title, ...b }), title: String(b.title ?? "").trim().slice(0, 300), memberId, createdBy: me.id } as typeof D.$inferInsert).returning();
  if (memberId !== me.id) await notify([memberId], { kind: "todo", title: `${me.name} added a to-do for you: ${d.title}`, body: d.dueDate ? `Due ${d.dueDate}` : null, link: "/todo" });
  return d;
}

async function mine(me: Me, id: string) {
  const [d] = await db.select().from(D).where(eq(D.id, id));
  if (!d) throw new HttpError(404, "To-do not found");
  if (d.memberId !== me.id && d.createdBy !== me.id && !can(me, "todo", 2)) throw new HttpError(403, "That's someone else's to-do.");
  return d;
}

/** Edits a to-do, or — for a task row — its status / adds the remark as a note. */
export async function updateTodo(me: Me, id: string, b: Record<string, unknown>, source: "todo" | "task") {
  if (source === "task") {
    if ("status" in b) await updateTask(me, id, { status: b.status === "done" ? "done" : "todo" });
    if ("remarks" in b && String(b.remarks ?? "").trim()) {
      await db.insert(schema.taskComments).values({ taskId: id, memberId: me.id, author: me.name, body: String(b.remarks).trim().slice(0, 4000) });
    }
    return { ok: true };
  }
  const before = await mine(me, id);
  const data = clean(b);
  if ("memberId" in b && b.memberId) { await checkMember(String(b.memberId)); data.memberId = String(b.memberId); }
  const [d] = await db.update(D).set(data).where(eq(D.id, id)).returning();
  if (data.memberId && data.memberId !== before.memberId && data.memberId !== me.id)
    await notify([data.memberId], { kind: "todo", title: `${me.name} passed you a to-do: ${d.title}`, link: "/todo" });
  if (data.status === "done" && before.status !== "done" && before.createdBy && before.createdBy !== me.id)
    await notify([before.createdBy], { kind: "todo", title: `${me.name} finished: ${d.title}`, link: "/todo" });
  return d;
}

export async function deleteTodo(me: Me, id: string) {
  await mine(me, id);
  await db.delete(D).where(eq(D.id, id));
}

/** Called every minute: to-do reminders that are due. */
export async function todoReminders() {
  const due = await db.select().from(D).where(and(isNull(D.remindedAt), lte(D.remindAt, new Date()), eq(D.status, "open"))).limit(500);
  for (const d of due) {
    await notify([d.memberId], { kind: "todo", title: `Reminder: ${d.title}`, body: d.remarks, link: "/todo", dedupeKey: `todo:${d.id}:${d.remindAt?.getTime()}` });
    await db.update(D).set({ remindedAt: new Date() }).where(eq(D.id, d.id));
  }
}
