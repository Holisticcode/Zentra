import { NextResponse } from "next/server";
import { and, desc, eq, inArray, isNull } from "drizzle-orm";
import { db, schema } from "@/db";
import { tenantApi } from "@/lib/auth";

const N = schema.notifications;

export const GET = tenantApi(async (_req, me) => NextResponse.json(
  me.id ? await db.select().from(N).where(eq(N.memberId, me.id)).orderBy(desc(N.createdAt)).limit(40) : [],
));

/** { ids } marks those read; { all: true } marks everything read. */
export const POST = tenantApi(async (req, me) => {
  if (!me.id) return NextResponse.json({ ok: true });
  const b = await req.json();
  const where = b.all ? and(eq(N.memberId, me.id), isNull(N.readAt)) : and(eq(N.memberId, me.id), inArray(N.id, Array.isArray(b.ids) ? b.ids : []));
  await db.update(N).set({ readAt: new Date() }).where(where);
  return NextResponse.json({ ok: true });
});
