import fs from "node:fs";
import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { HttpError, can, tenantApi } from "@/lib/auth";
import { getTask } from "@/lib/tasks";
import { MAX_UPLOAD, resolveFile, storeFile } from "@/lib/files";
import { notify } from "@/lib/notify";

type Ctx = { params: Promise<{ id: string }> };
const D = schema.documents;

/** Attach one or more files to a task. Only people who can see the task can download them. */
export const POST = tenantApi<Ctx>(async (req, me, { params }) => {
  const { id } = await params;
  const t = await getTask(me, id);
  if (!t) throw new HttpError(404, "Task not found");
  const files = (await req.formData()).getAll("file").filter((f): f is File => f instanceof File && f.size > 0);
  if (!files.length) throw new HttpError(400, "Choose a file.");
  if (files.length > 10) throw new HttpError(400, "Attach up to 10 files at a time.");
  const big = files.find((f) => f.size > MAX_UPLOAD);
  if (big) throw new HttpError(400, `${big.name} is over 10 MB.`);
  const saved = [];
  for (const f of files) {
    const [d] = await db.insert(D).values({ name: f.name.slice(0, 200), mime: f.type || null, size: f.size, storage: "local", path: await storeFile(me.tenant.publicId, f), folder: `task:${id}`, uploadedBy: me.id })
      .returning({ id: D.id, name: D.name, size: D.size, mime: D.mime, uploadedBy: D.uploadedBy, createdAt: D.createdAt });
    saved.push(d);
  }
  await notify([...t.assigneeIds, t.createdBy].filter((x): x is string => !!x && x !== me.id), {
    kind: "task", title: `${me.name} attached ${files.length === 1 ? files[0].name : `${files.length} files`} to “${t.title}”`, link: `/tasks?task=${id}`,
  });
  return NextResponse.json(saved);
});

/** Remove a file: whoever attached it, or a manager. */
export const DELETE = tenantApi<Ctx>(async (req, me, { params }) => {
  const { id } = await params;
  if (!(await getTask(me, id))) throw new HttpError(404, "Task not found");
  const fileId = req.nextUrl.searchParams.get("file") ?? "";
  const [d] = await db.select().from(D).where(and(eq(D.id, fileId), eq(D.folder, `task:${id}`)));
  if (!d) throw new HttpError(404, "File not found");
  if (d.uploadedBy !== me.id && !can(me, "tasks", 2)) throw new HttpError(403, "Only the person who attached it (or a manager) can remove it.");
  await db.delete(D).where(eq(D.id, d.id));
  if (d.path) await fs.promises.unlink(resolveFile(me.tenant.publicId, d.path)).catch(() => {});
  return NextResponse.json({ ok: true });
});
