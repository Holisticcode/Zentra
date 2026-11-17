import fs from "node:fs";
import { Readable } from "node:stream";
import { NextResponse } from "next/server";
import { and, eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { HttpError, can, tenantApi } from "@/lib/auth";
import { resolveFile } from "@/lib/files";

const D = schema.documents;
type Ctx = { params: Promise<{ id: string }> };

export const GET = tenantApi<Ctx>(async (req, me, { params }) => {
  const [d] = await db.select().from(D).where(eq(D.id, (await params).id));
  if (!d || /^(chat|task):/.test(d.folder ?? "")) throw new HttpError(404, "Document not found");
  if (d.storage === "drive") return NextResponse.redirect(d.webLink ?? "https://drive.google.com");
  const abs = resolveFile(me.tenant.publicId, d.path ?? "");
  if (!fs.existsSync(abs)) throw new HttpError(404, "The file is missing on the server.");
  const inline = req.nextUrl.searchParams.get("view") === "1" && /^(image\/(png|jpeg|gif|webp)|application\/pdf)$/.test(d.mime ?? "");
  return new Response(Readable.toWeb(fs.createReadStream(abs)) as ReadableStream, {
    headers: {
      "Content-Type": inline ? d.mime! : "application/octet-stream", "Content-Length": String(fs.statSync(abs).size),
      "Content-Disposition": `${inline ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(d.name)}`,
      "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "sandbox",
    },
  });
});

export const DELETE = tenantApi<Ctx>(async (_req, me, { params }) => {
  if (!can(me, "documents", 2)) throw new HttpError(403, "Your role can't delete documents.");
  const [d] = await db.delete(D).where(and(eq(D.id, (await params).id), sql`(${D.folder} is null or ${D.folder} !~ '^(chat|task):')`)).returning();
  if (d?.storage === "local" && d.path) fs.promises.rm(resolveFile(me.tenant.publicId, d.path), { force: true }).catch(() => {});
  return NextResponse.json({ ok: true });
});
