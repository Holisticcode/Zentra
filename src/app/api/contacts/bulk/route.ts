import { NextResponse } from "next/server";
import { tenantApi } from "@/lib/auth";
import { inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { updateContact } from "@/lib/workflow";

export const POST = tenantApi(async (req, me) => {
  const { ids, patch, action } = (await req.json()) as { ids: string[]; patch?: Record<string, unknown>; action?: string };
  if (!Array.isArray(ids) || !ids.length) return NextResponse.json({ error: "Select at least one contact." }, { status: 400 });
  if (action === "delete") {
    await db.delete(schema.contacts).where(inArray(schema.contacts.id, ids));
    return NextResponse.json({ ok: true, count: ids.length });
  }
  for (const id of ids) await updateContact(id, patch ?? {}, me.name);
  return NextResponse.json({ ok: true, count: ids.length });
});
