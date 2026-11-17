import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { tenantApi } from "@/lib/auth";
import { PRESETS, saveAccount, syncAccount } from "@/lib/mail";

export const GET = tenantApi(async () => NextResponse.json({ presets: PRESETS }));
export const POST = tenantApi(async (req, me) => {
  const id = await saveAccount(me, await req.json());
  const [acc] = await db.select().from(schema.mailAccounts).where(eq(schema.mailAccounts.id, id));
  const added = await syncAccount(acc);
  return NextResponse.json({ ok: true, added });
});
export const DELETE = tenantApi(async (_req, me) => {
  if (me.id) await db.delete(schema.mailAccounts).where(eq(schema.mailAccounts.memberId, me.id));
  return NextResponse.json({ ok: true });
});
