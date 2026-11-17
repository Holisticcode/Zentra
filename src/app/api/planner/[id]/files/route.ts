import fs from "node:fs";
import { NextResponse } from "next/server";
import { and, eq, like } from "drizzle-orm";
import { db, schema } from "@/db";
import { HttpError, tenantApi } from "@/lib/auth";
import { dayFolderOf } from "@/lib/planner";
import { MAX_UPLOAD, resolveFile, storeFile } from "@/lib/files";

type Ctx = { params: Promise<{ id: string }> };
const D = schema.documents;

/** Attach files to one day of a project's plan (multipart: day, file…). */
export const POST = tenantApi<Ctx>(async (req, me, { params }) => {
  const id = (await params).id;
  const form = await req.formData();
  const day = String(form.get("day") ?? "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new HttpError(400, "Pick a date.");
  const [p] = await db.select({ id: schema.projects.id }).from(schema.projects).where(eq(schema.projects.id, id));
  if (!p) throw new HttpError(404, "Project not found");
  const files = form.getAll("file").filter((f): f is File => f instanceof File && f.size > 0);
  if (!files.length) throw new HttpError(400, "Choose a file.");
  const big = files.find((f) => f.size > MAX_UPLOAD);
  if (big) throw new HttpError(400, `${big.name} is over 10 MB.`);
  const out = [];
  for (const f of files.slice(0, 10)) {
    const [d] = await db.insert(D).values({ name: f.name.slice(0, 200), mime: f.type || null, size: f.size, storage: "local", path: await storeFile(me.tenant.publicId, f), folder: dayFolderOf(id, day), uploadedBy: me.id })
      .returning({ id: D.id, name: D.name, size: D.size, mime: D.mime, folder: D.folder, uploadedBy: D.uploadedBy, createdAt: D.createdAt });
    out.push({ ...d, day });
  }
  return NextResponse.json(out);
});

/** Remove a file from a day of this project's plan. */
export const DELETE = tenantApi<Ctx>(async (req, me, { params }) => {
  const id = (await params).id;
  const fileId = req.nextUrl.searchParams.get("file") ?? "";
  const [d] = await db.select().from(D).where(and(eq(D.id, fileId), like(D.folder, `plan:${id}:%`)));
  if (!d) throw new HttpError(404, "File not found");
  await db.delete(D).where(eq(D.id, d.id));
  if (d.path) await fs.promises.unlink(resolveFile(me.tenant.publicId, d.path)).catch(() => {});
  return NextResponse.json({ ok: true });
});
