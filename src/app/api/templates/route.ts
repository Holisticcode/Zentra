import { NextResponse } from "next/server";
import { tenantApi } from "@/lib/auth";
import { asc, eq } from "drizzle-orm";
import { db, savepoint, schema } from "@/db";

const T = schema.emailTemplates;

export const GET = tenantApi(async () => NextResponse.json(await db.select().from(T).orderBy(asc(T.name))));
export const POST = tenantApi(async (req) => {
  const b = await req.json();
  if (!b.name?.trim() || !b.subject?.trim()) return NextResponse.json({ error: "Add a name and subject." }, { status: 400 });
  const data = { name: b.name.trim(), subject: b.subject, body: b.body ?? "", enabled: Boolean(b.enabled), triggerStage: b.triggerStage || null };
  try {
    const [t] = await savepoint(() => b.id
      ? db.update(T).set(data).where(eq(T.id, b.id)).returning()
      : db.insert(T).values(data).returning());
    return NextResponse.json(t);
  } catch {
    return NextResponse.json({ error: "Another template already sends on that stage." }, { status: 400 });
  }
});
export const DELETE = tenantApi(async (req) => {
  const id = req.nextUrl.searchParams.get("id");
  if (id) await db.delete(T).where(eq(T.id, id));
  return NextResponse.json({ ok: true });
});
