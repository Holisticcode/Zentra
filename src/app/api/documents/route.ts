import { NextResponse } from "next/server";
import { desc, eq, ilike, and, sql, type SQL } from "drizzle-orm";
import { db, schema } from "@/db";
import { HttpError, can, tenantApi } from "@/lib/auth";
import { MAX_UPLOAD, storeFile } from "@/lib/files";
import { uploadToDrive } from "@/lib/drive";

const D = schema.documents, C = schema.contacts, M = schema.teamMembers;

export const GET = tenantApi(async (req) => {
  const p = req.nextUrl.searchParams;
  // Files shared in conversations belong to those conversations, not the Documents library.
  const conds: (SQL | undefined)[] = [sql`(${D.folder} is null or ${D.folder} !~ '^(chat|task):')`];
  if (p.get("contact")) conds.push(eq(D.contactId, p.get("contact")!));
  if (p.get("q")) conds.push(ilike(D.name, `%${p.get("q")}%`));
  return NextResponse.json(await db.select({ d: D, contactName: C.fullName, uploader: M.name }).from(D)
    .leftJoin(C, eq(C.id, D.contactId)).leftJoin(M, eq(M.id, D.uploadedBy)).where(and(...conds)).orderBy(desc(D.createdAt)).limit(500));
});

/** multipart form: file, contactId?, folder?, target = "server" | "drive" */
export const POST = tenantApi(async (req, me) => {
  if (!can(me, "documents", 2)) throw new HttpError(403, "Your role can view documents but not upload them.");
  const form = await req.formData();
  const file = form.get("file");
  if (!(file instanceof File) || !file.size) throw new HttpError(400, "Choose a file.");
  if (file.size > MAX_UPLOAD) throw new HttpError(400, "Files can be up to 10 MB.");
  const contactId = (form.get("contactId") as string) || null;
  if (contactId) { const [c] = await db.select({ id: C.id }).from(C).where(eq(C.id, contactId)); if (!c) throw new HttpError(404, "Lead not found"); }
  const base = { name: file.name.slice(0, 200), mime: file.type || null, size: file.size, contactId, folder: ((form.get("folder") as string) || "").replace(/^(chat|task):/, "") || null, uploadedBy: me.id };
  let row;
  if (form.get("target") === "drive") {
    const g = await uploadToDrive(file, (form.get("driveFolderId") as string) || undefined);
    [row] = await db.insert(D).values({ ...base, storage: "drive", driveFileId: g.id, webLink: g.webViewLink }).returning();
  } else {
    [row] = await db.insert(D).values({ ...base, storage: "local", path: await storeFile(me.tenant.publicId, file) }).returning();
  }
  if (contactId) await db.insert(schema.activities).values({ contactId, type: "note", actor: me.name, title: `Added document “${row.name}”` });
  return NextResponse.json(row);
});
