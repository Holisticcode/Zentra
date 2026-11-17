import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { tenantApi } from "@/lib/auth";
type Ctx = { params: Promise<{ id: string }> };

export const POST = tenantApi<Ctx>(async (req, me, { params }) => {
  const { id } = await params;
  const { body } = await req.json();
  if (!body?.trim()) return NextResponse.json({ error: "Write something first." }, { status: 400 });
  const [note] = await db.insert(schema.notes).values({ contactId: id, body: body.trim(), author: me.name }).returning();
  await db.insert(schema.activities).values({ contactId: id, type: "note", actor: me.name, title: "Added a note", detail: body.trim().slice(0, 240) });
  return NextResponse.json(note);
});

export const DELETE = tenantApi<Ctx>(async (req, _me, { params }) => {
  const { id } = await params;
  const noteId = req.nextUrl.searchParams.get("noteId");
  if (noteId) await db.delete(schema.notes).where(and(eq(schema.notes.id, noteId), eq(schema.notes.contactId, id)));
  return NextResponse.json({ ok: true });
});
