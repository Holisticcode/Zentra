import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { HttpError, tenantApi } from "@/lib/auth";
import { syncAccount } from "@/lib/mail";

export const POST = tenantApi(async (_req, me) => {
  const [acc] = await db.select().from(schema.mailAccounts).where(eq(schema.mailAccounts.memberId, me.id ?? ""));
  if (!acc) throw new HttpError(400, "Connect your mailbox first.");
  const added = await syncAccount(acc);
  const [after] = await db.select({ lastError: schema.mailAccounts.lastError }).from(schema.mailAccounts).where(eq(schema.mailAccounts.id, acc.id));
  return NextResponse.json({ added, error: after?.lastError ?? null });
});
