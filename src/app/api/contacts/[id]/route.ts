import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getContactDetail } from "@/lib/queries";
import { db, schema } from "@/db";
import { updateContact } from "@/lib/workflow";
import { tenantApi } from "@/lib/auth";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

export const GET = tenantApi<Ctx>(async (_req, _me, { params }) => {
  const { id } = await params;
  const c = await getContactDetail(id);
  if (!c) return NextResponse.json({ error: "This contact no longer exists." }, { status: 404 });
  return NextResponse.json(c);
});

export const PATCH = tenantApi<Ctx>(async (req, me, { params }) => {
  const { id } = await params;
  try {
    await updateContact(id, await req.json(), me.name);
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Update failed" }, { status: 400 });
  }
  return NextResponse.json(await getContactDetail(id));
});

export const DELETE = tenantApi<Ctx>(async (_req, _me, { params }) => {
  const { id } = await params;
  await db.delete(schema.contacts).where(eq(schema.contacts.id, id));
  return NextResponse.json({ ok: true });
});
