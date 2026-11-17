import fs from "node:fs";
import { resolveFile } from "@/lib/files";
import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { HttpError, can, tenantApi } from "@/lib/auth";
import { duplicateTask, getTask, myRunningTimer, startTimer, updateTask } from "@/lib/tasks";

type Ctx = { params: Promise<{ id: string }> };

/**
 * ?open=1 from an assignee starts their timer — unless they already have one running on another
 * task (opening a task to read it never stops their clock). The reply says which timer is running.
 */
export const GET = tenantApi<Ctx>(async (req, me, { params }) => {
  const { id } = await params;
  let t = await getTask(me, id);
  if (!t) throw new HttpError(404, "Task not found");
  if (req.nextUrl.searchParams.get("open") === "1" && me.id && t.assigneeIds.includes(me.id)) {
    await startTimer(me, id, { auto: true });
    t = await getTask(me, id);
  }
  const running = me.id ? await myRunningTimer(me.id) : null;
  return NextResponse.json({ ...t, myTimer: running });
});
export const PATCH = tenantApi<Ctx>(async (req, me, { params }) => NextResponse.json(await updateTask(me, (await params).id, await req.json())));
export const DELETE = tenantApi<Ctx>(async (_req, me, { params }) => {
  const { id } = await params;
  const t = await getTask(me, id);
  if (!t) throw new HttpError(404, "Task not found");
  if (!can(me, "tasks", 2) && t.createdBy !== me.id) throw new HttpError(403, "Only the person who created it (or a manager) can delete it.");
  await db.delete(schema.tasks).where(eq(schema.tasks.id, id));
  // Its attached files go with it.
  const files = await db.delete(schema.documents).where(eq(schema.documents.folder, `task:${id}`)).returning({ path: schema.documents.path });
  for (const f of files) if (f.path) await fs.promises.unlink(resolveFile(me.tenant.publicId, f.path)).catch(() => {});
  return NextResponse.json({ ok: true });
});

/** Duplicate: POST /api/tasks/:id with { action: "duplicate" }. */
export const POST = tenantApi<Ctx>(async (req, me, { params }) => {
  const { action } = await req.json().catch(() => ({}));
  if (action !== "duplicate") throw new HttpError(400, "Unknown action");
  return NextResponse.json(await duplicateTask(me, (await params).id));
});
