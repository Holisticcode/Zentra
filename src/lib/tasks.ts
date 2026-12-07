import { and, asc, desc, eq, exists, ilike, inArray, isNull, ne, notInArray, or, sql, type SQL } from "drizzle-orm";
import { db, schema } from "@/db";
import { can, type Me } from "./auth";
import { HttpError } from "./errors";
import { notify } from "./notify";

const T = schema.tasks, TA = schema.taskAssignees, TE = schema.timeEntries;
export const STATUSES = ["todo", "in_progress", "review", "done", "closed"] as const;
export const PRIORITIES = ["urgent", "high", "normal", "low"] as const;
export const REPEAT_UNITS = ["day", "weekday", "week", "month"] as const;

/** People with "own tasks" access see tasks assigned to them or created by them. */
function scope(me: Me): SQL | undefined {
  if (can(me, "tasks", 2)) return undefined;
  const mine = sql`exists (select 1 from zentra_task_assignees a where a.task_id = zentra_tasks.id and a.member_id = ${me.id ?? ""})`;
  return or(mine, eq(T.createdBy, me.id ?? ""));
}

// Table-qualified on purpose: inside the subquery an unqualified "id" would mean the time entry's id.
const timeSql = sql<number>`coalesce((select sum(extract(epoch from (coalesce(e.ended_at, now()) - e.started_at)))::int from zentra_time_entries e where e.task_id = zentra_tasks.id), 0)`;
const noteCountSql = sql<number>`(select count(*)::int from zentra_task_comments c where c.task_id = zentra_tasks.id and not c.is_draft)`;
const fileCountSql = sql<number>`(select count(*)::int from zentra_documents d where d.folder = 'task:' || zentra_tasks.id)`;
const lastNoteSql = sql<string | null>`(select c.author || ': ' || c.body from zentra_task_comments c where c.task_id = zentra_tasks.id and not c.is_draft order by c.created_at desc limit 1)`;
/** Hours after completion when a task's notes are hidden from people without full Task notes access. */
export const NOTES_HIDE_AFTER_H = 24;
/** Pin, edit pinned notes, delete notes, see notes of long-finished tasks: owners and roles with Task notes at full. */
export const notesAdmin = (me: Me) => can(me, "task_notes", 2);
const finishedState = (s: string) => s === "done" || s === "closed";
/** Notes are hidden from this person: finished more than 24 hours ago and they don't have full Task notes access. */
export function notesHidden(me: Me, t: { status: string; completedAt: Date | string | null }) {
  if (notesAdmin(me) || !finishedState(t.status) || !t.completedAt) return false;
  return Date.now() - new Date(t.completedAt).getTime() > NOTES_HIDE_AFTER_H * 3600_000;
}

/** Earliest date first (due date, else start date); tasks without dates last. */
const byDate = [sql`coalesce(${T.dueDate}, ${T.startDate}) asc nulls last`, asc(T.sort), desc(T.createdAt)];

export async function listTasks(me: Me, f: { assignee?: string; project?: string; closed?: string; state?: string; q?: string; from?: string; to?: string }) {
  const conds: (SQL | undefined)[] = [scope(me)];
  // state: open (not done or closed) | completed (done or closed) | all. Older callers send closed=1 instead.
  if (f.state === "open") conds.push(notInArray(T.status, ["done", "closed"]));
  else if (f.state === "completed") conds.push(inArray(T.status, ["done", "closed"]));
  else if (f.state !== "all" && f.closed !== "1") conds.push(ne(T.status, "closed"));
  const DAY = /^\d{4}-\d{2}-\d{2}$/;
  if (f.from && !DAY.test(f.from)) f.from = undefined;
  if (f.to && !DAY.test(f.to)) f.to = undefined;
  if (f.project === "none") conds.push(isNull(T.projectId)); else if (f.project) conds.push(eq(T.projectId, f.project));
  if (f.assignee) conds.push(sql`exists (select 1 from zentra_task_assignees a where a.task_id = zentra_tasks.id and a.member_id = ${f.assignee === "me" ? me.id ?? "" : f.assignee})`);
  if (f.q?.trim()) conds.push(ilike(T.title, `%${f.q.trim().replace(/[%_\\]/g, "\\$&")}%`));
  if (f.from) conds.push(sql`coalesce(${T.dueDate}, ${T.startDate}) >= ${f.from}`);
  if (f.to) conds.push(sql`coalesce(${T.startDate}, ${T.dueDate}) <= ${f.to}`);
  const rows = await db.select({ t: T, timeSec: timeSql, noteCount: noteCountSql, lastNote: lastNoteSql, fileCount: fileCountSql }).from(T).where(and(...conds)).orderBy(...byDate).limit(1000);
  const ids = rows.map((r) => r.t.id);
  const [assignees, running] = ids.length ? await Promise.all([
    db.select().from(TA).where(inArray(TA.taskId, ids)),
    db.select().from(TE).where(and(inArray(TE.taskId, ids), isNull(TE.endedAt))),
  ]) : [[], []];
  return rows.map(({ t, timeSec, noteCount, lastNote, fileCount }) => notesHidden(me, t) ? ({
    ...t, description: null, timeSec, noteCount: 0, lastNote: null, fileCount, notesHidden: true,
    assigneeIds: assignees.filter((a) => a.taskId === t.id).map((a) => a.memberId),
    runningFor: running.filter((r) => r.taskId === t.id).map((r) => ({ memberId: r.memberId, startedAt: r.startedAt })),
  }) : ({
    ...t, timeSec, noteCount, lastNote, fileCount, notesHidden: false,
    assigneeIds: assignees.filter((a) => a.taskId === t.id).map((a) => a.memberId),
    runningFor: running.filter((r) => r.taskId === t.id).map((r) => ({ memberId: r.memberId, startedAt: r.startedAt })),
  }));
}
export type TaskRow = Awaited<ReturnType<typeof listTasks>>[number];

export async function getTask(me: Me, id: string) {
  const [row] = await db.select({ t: T, timeSec: timeSql }).from(T).where(and(eq(T.id, id), scope(me)));
  if (!row) return null;
  const D = schema.documents;
  const [assignees, entries, comments, files] = await Promise.all([
    db.select().from(TA).where(eq(TA.taskId, id)),
    db.select().from(TE).where(eq(TE.taskId, id)).orderBy(desc(TE.startedAt)).limit(50),
    db.select().from(schema.taskComments).where(and(eq(schema.taskComments.taskId, id), or(eq(schema.taskComments.isDraft, false), eq(schema.taskComments.memberId, me.id ?? "")))).orderBy(desc(schema.taskComments.createdAt)),
    db.select({ id: D.id, name: D.name, size: D.size, mime: D.mime, uploadedBy: D.uploadedBy, createdAt: D.createdAt }).from(D).where(eq(D.folder, `task:${id}`)).orderBy(desc(D.createdAt)),
  ]);
  const hidden = notesHidden(me, row.t);
  return {
    ...row.t, description: hidden ? null : row.t.description, timeSec: row.timeSec, assigneeIds: assignees.map((a) => a.memberId), entries,
    comments: hidden ? [] : comments, files, notesHidden: hidden, canManageNotes: notesAdmin(me),
  };
}

const clean = (b: Record<string, unknown>) => {
  const d: Partial<typeof T.$inferInsert> = {};
  if ("title" in b) { const v = String(b.title ?? "").trim(); if (!v) throw new HttpError(400, "Give the task a name."); d.title = v; }
  if ("description" in b) d.description = (b.description as string) || null;
  if ("projectId" in b) d.projectId = (b.projectId as string) || null;
  if ("typeId" in b) d.typeId = (b.typeId as string) || null;
  if ("contactId" in b) d.contactId = (b.contactId as string) || null;
  if ("status" in b) { if (!STATUSES.includes(b.status as never)) throw new HttpError(400, "Unknown status"); d.status = b.status as string; }
  if ("priority" in b) { if (!PRIORITIES.includes(b.priority as never)) throw new HttpError(400, "Unknown priority"); d.priority = b.priority as string; }
  for (const k of ["startDate", "dueDate"] as const) if (k in b) {
    const v = (b[k] as string) || null;
    if (v && !/^\d{4}-\d{2}-\d{2}$/.test(v)) throw new HttpError(400, "Dates must be YYYY-MM-DD.");
    d[k] = v;
  }
  if ("sort" in b) d.sort = Number(b.sort) || 0;
  if ("repeatUnit" in b) {
    const u = (b.repeatUnit as string) || null;
    if (u && !REPEAT_UNITS.includes(u as never)) throw new HttpError(400, "Pick how often it repeats.");
    d.repeatUnit = u;
  }
  if ("repeatEvery" in b) { const n = Math.round(Number(b.repeatEvery)); if (!(n >= 1 && n <= 365)) throw new HttpError(400, "Repeat every 1 to 365."); d.repeatEvery = n; }
  if ("repeatUntil" in b) {
    const v = (b.repeatUntil as string) || null;
    if (v && !/^\d{4}-\d{2}-\d{2}$/.test(v)) throw new HttpError(400, "Dates must be YYYY-MM-DD.");
    d.repeatUntil = v;
  }
  if (d.startDate && d.dueDate && d.startDate > d.dueDate) throw new HttpError(400, "The due date is before the start date.");
  return d;
};

/** Anyone with Tasks access can assign work to anyone in the company (they keep seeing tasks they created). */
async function allowedAssignees(_me: Me, ids: unknown) {
  const list = Array.isArray(ids) ? [...new Set(ids.map(String))] : [];
  if (!list.length) return list;
  const found = await db.select({ id: schema.teamMembers.id }).from(schema.teamMembers).where(inArray(schema.teamMembers.id, list));
  if (found.length !== list.length) throw new HttpError(400, "Some of those people aren't in your team.");
  return list;
}

export async function createTask(me: Me, b: Record<string, unknown>, opts: { copyOf?: boolean } = {}) {
  const data = clean({ status: "todo", priority: "normal", ...b });
  // A clone keeps the original's pinned notes; writing new ones needs Task notes access.
  if (data.description && !opts.copyOf && !notesAdmin(me)) throw new HttpError(403, "Only the owner or someone with Task notes access can write pinned notes.");
  const assigneeIds = await allowedAssignees(me, b.assigneeIds ?? (me.id ? [me.id] : []));
  const finishedNow = data.status === "closed" || data.status === "done";
  const [t] = await db.insert(T).values({
    ...(data as typeof T.$inferInsert), createdBy: me.id, closedAt: data.status === "closed" ? new Date() : null,
    assignedAt: assigneeIds.length ? new Date() : null, completedAt: finishedNow ? new Date() : null,
  }).returning();
  if (assigneeIds.length) await db.insert(TA).values(assigneeIds.map((memberId) => ({ taskId: t.id, memberId })));
  await notify(assigneeIds.filter((x) => x !== me.id), { kind: "task", title: `${me.name} assigned you “${t.title}”`, body: t.dueDate ? `Due ${t.dueDate}` : null, link: `/tasks?task=${t.id}` });
  return t;
}

export async function updateTask(me: Me, id: string, b: Record<string, unknown>) {
  const before = await getTask(me, id);
  if (!before) throw new HttpError(404, "Task not found");
  const isAssignee = me.id && before.assigneeIds.includes(me.id);
  if (!can(me, "tasks", 2) && !isAssignee && before.createdBy !== me.id) throw new HttpError(403, "You can only change tasks assigned to you.");
  const data = clean(b);
  if ("description" in data && (data.description ?? null) !== (before.description ?? null) && !notesAdmin(me))
    throw new HttpError(403, "Only the owner or someone with Task notes access can change pinned notes.");
  if (before.notesHidden) delete data.description;
  if (data.status && data.status !== before.status) {
    data.closedAt = data.status === "closed" ? new Date() : null;
    // Time taken stops when it's done or closed, and carries on if it's reopened.
    const fin = (x: string) => x === "done" || x === "closed";
    if (fin(data.status) && !fin(before.status)) data.completedAt = new Date();
    if (!fin(data.status)) data.completedAt = null;
  }
  if (Object.keys(data).length) await db.update(T).set(data).where(eq(T.id, id));
  if (data.status === "closed" || data.status === "done") await db.update(TE).set({ endedAt: new Date() }).where(and(eq(TE.taskId, id), isNull(TE.endedAt)));
  const finished = (s: string) => s === "done" || s === "closed";
  if (data.status && finished(data.status) && !finished(before.status)) await createNextRepeat(me, id);
  if ("assigneeIds" in b) {
    const next = await allowedAssignees(me, b.assigneeIds);
    await db.delete(TA).where(eq(TA.taskId, id));
    if (next.length) await db.insert(TA).values(next.map((memberId) => ({ taskId: id, memberId })));
    if (next.length && !before.assignedAt) await db.update(T).set({ assignedAt: new Date() }).where(eq(T.id, id));
    const added = next.filter((x) => !before.assigneeIds.includes(x) && x !== me.id);
    await notify(added, { kind: "task", title: `${me.name} assigned you “${data.title ?? before.title}”`, link: `/tasks?task=${id}` });
  }
  if (data.status && data.status !== before.status && before.createdBy && before.createdBy !== me.id)
    await notify([before.createdBy], { kind: "task", title: `“${before.title}” is now ${data.status.replace("_", " ")}`, body: `Updated by ${me.name}`, link: `/tasks?task=${id}` });
  return getTask(me, id);
}

/** A copy of a task to edit: same notes, people, project, priority and dates; starts as To do. */
export async function duplicateTask(me: Me, id: string) {
  const t = await getTask(me, id);
  if (!t) throw new HttpError(404, "Task not found");
  return createTask(me, {
    title: `${t.title} (copy)`, description: t.description, projectId: t.projectId, typeId: t.typeId, contactId: t.contactId,
    priority: t.priority, startDate: t.startDate, dueDate: t.dueDate, status: "todo", assigneeIds: t.assigneeIds,
    repeatUnit: t.repeatUnit, repeatEvery: t.repeatEvery, repeatUntil: t.repeatUntil,
  }, { copyOf: true });
}

// ------------------------------------------------------------------ repeating tasks
const isoDay = (d: Date) => d.toISOString().slice(0, 10);
const utc = (iso: string) => new Date(`${iso}T00:00:00Z`);

/** The date one repeat after `iso`. Months keep the day where they can (31 Jan → 28 Feb). */
export function stepDate(iso: string, unit: string, every: number): string {
  const d = utc(iso);
  if (unit === "day") d.setUTCDate(d.getUTCDate() + every);
  else if (unit === "week") d.setUTCDate(d.getUTCDate() + 7 * every);
  else if (unit === "weekday") {
    let n = every;
    while (n > 0) { d.setUTCDate(d.getUTCDate() + 1); if (d.getUTCDay() % 6 !== 0) n--; }
  } else {
    const day = d.getUTCDate();
    d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() + every);
    const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
    d.setUTCDate(Math.min(day, last));
  }
  return isoDay(d);
}

/**
 * A repeating task was just finished: create the next one (same people, notes brief, project and
 * priority) with its dates moved forward. The repeat moves to the new task, so finishing or
 * reopening the old one again never creates a second copy.
 */
async function createNextRepeat(me: Me, id: string) {
  const [t] = await db.select().from(T).where(eq(T.id, id));
  if (!t?.repeatUnit) return null;
  const today = new Date().toLocaleDateString("en-CA");
  const anchor = t.dueDate ?? t.startDate ?? today;
  let due = stepDate(anchor, t.repeatUnit, t.repeatEvery);
  while (due < today && !t.dueDate && !t.startDate) due = stepDate(due, t.repeatUnit, t.repeatEvery);
  await db.update(T).set({ repeatUnit: null }).where(eq(T.id, id));
  if (t.repeatUntil && due > t.repeatUntil) return null;   // the series has ended
  const shift = (iso: string | null) => (iso ? isoDay(new Date(utc(iso).getTime() + (utc(due).getTime() - utc(anchor).getTime()))) : null);
  const [next] = await db.insert(T).values({
    title: t.title, description: t.description, projectId: t.projectId, typeId: t.typeId, contactId: t.contactId, createdBy: t.createdBy,
    status: "todo", priority: t.priority, startDate: t.startDate ? shift(t.startDate) : null, dueDate: t.dueDate || !t.startDate ? due : null,
    repeatUnit: t.repeatUnit, repeatEvery: t.repeatEvery, repeatUntil: t.repeatUntil, repeatedFrom: t.id, sort: t.sort,
    assignedAt: new Date(),
  }).returning();
  const people = await db.select().from(TA).where(eq(TA.taskId, id));
  if (people.length) await db.insert(TA).values(people.map((p) => ({ taskId: next.id, memberId: p.memberId })));
  await notify(people.map((p) => p.memberId).filter((x) => x !== me.id), {
    kind: "task", title: `Next “${t.title}” is due ${next.dueDate ?? next.startDate}`, body: "Repeating task", link: `/tasks?task=${next.id}`,
  });
  return next;
}

/** This person's running timer, if any (shown in the top bar on every page). */
export async function myRunningTimer(memberId: string) {
  const [r] = await db.select({ taskId: TE.taskId, startedAt: TE.startedAt, title: T.title }).from(TE).innerJoin(T, eq(T.id, TE.taskId))
    .where(and(eq(TE.memberId, memberId), isNull(TE.endedAt))).limit(1);
  return r ?? null;
}

/**
 * Starts this person's timer on a task. Pressing Start switches from any other running timer;
 * just opening a task (`auto`) only starts it when no other timer of theirs is running.
 */
export async function startTimer(me: Me, id: string, opts: { auto?: boolean } = {}) {
  if (!me.id) return;
  const t = await getTask(me, id);
  if (!t) throw new HttpError(404, "Task not found");
  if (t.status === "closed" || t.status === "done") return;
  const [running] = await db.select().from(TE).where(and(eq(TE.memberId, me.id), isNull(TE.endedAt)));
  if (running?.taskId === id) return;
  if (running && opts.auto) return;
  if (running) await db.update(TE).set({ endedAt: new Date() }).where(eq(TE.id, running.id));
  await db.insert(TE).values({ taskId: id, memberId: me.id });
  if (t.status === "todo") await db.update(T).set({ status: "in_progress" }).where(eq(T.id, id));
}

export async function stopTimer(memberId: string, taskId?: string) {
  await db.update(TE).set({ endedAt: new Date() }).where(and(eq(TE.memberId, memberId), isNull(TE.endedAt), taskId ? eq(TE.taskId, taskId) : undefined));
}
