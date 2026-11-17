import { NextResponse } from "next/server";
import { desc, eq, isNull } from "drizzle-orm";
import { db, schema } from "@/db";
import { HttpError, tenantApi } from "@/lib/auth";
import { createApiKey } from "@/lib/apikeys";

const K = schema.apiKeys;

export const GET = tenantApi(async () => NextResponse.json(
  await db.select({ id: K.id, name: K.name, prefix: K.prefix, lastUsedAt: K.lastUsedAt, createdAt: K.createdAt }).from(K).where(isNull(K.revokedAt)).orderBy(desc(K.createdAt)),
));

export const POST = tenantApi(async (req, me) => {
  const name = String((await req.json()).name ?? "").trim();
  if (!name) throw new HttpError(400, "Name the key after the system that will use it.");
  return NextResponse.json({ key: await createApiKey(name, me.id) });
});

export const DELETE = tenantApi(async (req) => {
  const id = req.nextUrl.searchParams.get("id");
  if (id) await db.update(K).set({ revokedAt: new Date() }).where(eq(K.id, id));
  return NextResponse.json({ ok: true });
});
