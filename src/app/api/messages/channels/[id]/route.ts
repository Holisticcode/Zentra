import { NextResponse } from "next/server";
import { HttpError, tenantApi } from "@/lib/auth";
import { leaveGroup, membership, postMessage, readMessages, updateGroup } from "@/lib/chat";
import { db, schema } from "@/db";
import { MAX_UPLOAD, storeFile } from "@/lib/files";

type Ctx = { params: Promise<{ id: string }> };
export const GET = tenantApi<Ctx>(async (req, me, { params }) => NextResponse.json(await readMessages(me, (await params).id, req.nextUrl.searchParams.get("after") ?? undefined)));

/** JSON { body, mentions } — or multipart with a file (the paperclip), plus optional body and mentions. */
export const POST = tenantApi<Ctx>(async (req, me, { params }) => {
  const id = (await params).id;
  if ((req.headers.get("content-type") ?? "").startsWith("multipart/form-data")) {
    await membership(me, id);
    const form = await req.formData();
    const file = form.get("file");
    if (!(file instanceof File) || !file.size) throw new HttpError(400, "Choose a file.");
    if (file.size > MAX_UPLOAD) throw new HttpError(400, "Files can be up to 10 MB.");
    // Kept with the company's files, in a folder only this conversation's members can download from.
    const [d] = await db.insert(schema.documents).values({
      name: file.name.slice(0, 200), mime: file.type || null, size: file.size, storage: "local",
      path: await storeFile(me.tenant.publicId, file), folder: `chat:${id}`, uploadedBy: me.id,
    }).returning();
    const mentions = JSON.parse(String(form.get("mentions") ?? "[]"));
    return NextResponse.json(await postMessage(me, id, String(form.get("body") ?? ""), {
      mentions: Array.isArray(mentions) ? mentions.map(String) : [], attachment: { id: d.id, name: d.name, size: d.size, mime: d.mime },
    }));
  }
  const b = await req.json();
  return NextResponse.json(await postMessage(me, id, String(b.body ?? ""), { mentions: Array.isArray(b.mentions) ? b.mentions.map(String) : [] }));
});
export const PATCH = tenantApi<Ctx>(async (req, me, { params }) => { await updateGroup(me, (await params).id, await req.json()); return NextResponse.json({ ok: true }); });
export const DELETE = tenantApi<Ctx>(async (_req, me, { params }) => { await leaveGroup(me, (await params).id); return NextResponse.json({ ok: true }); });
