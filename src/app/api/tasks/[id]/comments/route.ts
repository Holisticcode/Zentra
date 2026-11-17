import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { HttpError, can, tenantApi } from "@/lib/auth";
import { getTask } from "@/lib/tasks";
import { notify } from "@/lib/notify";

export const POST = tenantApi<{ params: Promise<{ id: string }> }>(async (req, me, { params }) => {
  const { id } = await params;
  const t = await getTask(me, id);
  if (!t) throw new HttpError(404, "Task not found");
  const body = String((await req.json()).body ?? "").trim();
  if (!body) throw new HttpError(400, "Write something first.");
  const [c] = await db.insert(schema.taskComments).values({ taskId: id, memberId: me.id, author: me.name, body }).returning();
  await notify([...t.assigneeIds, t.createdBy].filter((x) => x !== me.id), { kind: "task", title: `${me.name} added a note to “${t.title}”`, body: body.slice(0, 140), link: `/tasks?task=${id}` });
  return NextResponse.json(c);
});

/** Delete a note: the person who wrote it, or a manager. */
export const DELETE = tenantApi<{ params: Promise<{ id: string }> }>(async (req, me, { params }) => {
  const { id } = await params;
  const t = await getTask(me, id);
  if (!t) throw new HttpError(404, "Task not found");
  const noteId = req.nextUrl.searchParams.get("note") ?? "";
  const C = schema.taskComments;
  const [c] = await db.select().from(C).where(and(eq(C.id, noteId), eq(C.taskId, id)));
  if (!c) throw new HttpError(404, "Note not found");
  if (c.memberId !== me.id && !can(me, "tasks", 2)) throw new HttpError(403, "Only the person who wrote it (or a manager) can delete it.");
  await db.delete(C).where(eq(C.id, noteId));
  return NextResponse.json({ ok: true });
});
