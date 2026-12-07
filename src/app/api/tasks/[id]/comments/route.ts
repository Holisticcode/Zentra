import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { HttpError, tenantApi } from "@/lib/auth";
import { getTask, notesAdmin } from "@/lib/tasks";
import { notify } from "@/lib/notify";

type Ctx = { params: Promise<{ id: string }> };
const C = schema.taskComments;

async function load(me: Parameters<typeof getTask>[0], id: string) {
  const t = await getTask(me, id);
  if (!t) throw new HttpError(404, "Task not found");
  return t;
}
async function note(taskId: string, noteId: string) {
  const [c] = await db.select().from(C).where(and(eq(C.id, noteId), eq(C.taskId, taskId)));
  if (!c) throw new HttpError(404, "Note not found");
  return c;
}

export const POST = tenantApi<Ctx>(async (req, me, { params }) => {
  const { id } = await params;
  const t = await load(me, id);
  const j = await req.json();
  const body = String(j.body ?? "").trim();
  const draft = j.draft === true;
  if (!body) throw new HttpError(400, "Write something first.");
  if (body.length > 20_000) throw new HttpError(400, "That note is too long.");
  const [c] = await db.insert(C).values({ taskId: id, memberId: me.id, author: me.name, body, isDraft: draft }).returning();
  if (!draft) await notify([...t.assigneeIds, t.createdBy].filter((x) => x !== me.id), { kind: "task", title: `${me.name} added a note to “${t.title}”`, body: body.slice(0, 140), link: `/tasks?task=${id}` });
  return NextResponse.json(c);
});

/**
 * ?note=<id> with { body }: edit a note. People edit their own notes; full Task notes access edits any.
 * ?note=<id> with { pin: true }: add the note to the task's pinned notes (Task notes access only).
 */
export const PATCH = tenantApi<Ctx>(async (req, me, { params }) => {
  const { id } = await params;
  const t = await load(me, id);
  if (t.notesHidden) throw new HttpError(403, "This task's notes are closed.");
  const c = await note(id, req.nextUrl.searchParams.get("note") ?? "");
  const b = await req.json();
  // Drafts are private to their author.
  if (c.isDraft && c.memberId !== me.id) throw new HttpError(404, "Note not found");
  if (b.publish) {
    if (!c.isDraft) return NextResponse.json(c);
    const [u] = await db.update(C).set({ isDraft: false, createdAt: new Date() }).where(eq(C.id, c.id)).returning();
    await notify([...t.assigneeIds, t.createdBy].filter((x) => x !== me.id), { kind: "task", title: `${me.name} added a note to “${t.title}”`, body: c.body.slice(0, 140), link: `/tasks?task=${id}` });
    return NextResponse.json(u);
  }
  if (b.pin) {
    if (c.isDraft) throw new HttpError(400, "Publish the draft before pinning it.");
    if (!notesAdmin(me)) throw new HttpError(403, "Only the owner or someone with Task notes access can pin notes.");
    const pinned = [t.description?.trim(), c.body.trim()].filter(Boolean).join("\n\n");
    await db.update(schema.tasks).set({ description: pinned }).where(eq(schema.tasks.id, id));
    return NextResponse.json({ ok: true, description: pinned });
  }
  if (c.memberId !== me.id && !notesAdmin(me)) throw new HttpError(403, "You can edit your own notes only.");
  const body = String(b.body ?? "").trim();
  if (!body) throw new HttpError(400, "A note can't be empty. Ask someone with Task notes access to delete it.");
  if (body.length > 20_000) throw new HttpError(400, "That note is too long.");
  const [u] = await db.update(C).set({ body, editedAt: new Date() }).where(eq(C.id, c.id)).returning();
  return NextResponse.json(u);
});

/** Delete a note: owners and roles with full Task notes access only. */
export const DELETE = tenantApi<Ctx>(async (req, me, { params }) => {
  const { id } = await params;
  await load(me, id);
  const c = await note(id, req.nextUrl.searchParams.get("note") ?? "");
  // A draft can be deleted by its author only; published notes by owners and Task notes access.
  if (c.isDraft) { if (c.memberId !== me.id) throw new HttpError(404, "Note not found"); }
  else if (!notesAdmin(me)) throw new HttpError(403, "Only the owner or someone with Task notes access can delete notes.");
  await db.delete(C).where(eq(C.id, c.id));
  return NextResponse.json({ ok: true });
});
