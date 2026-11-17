import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { HttpError, audit, platformApi } from "@/lib/auth";
import { resetUserPassword } from "@/lib/identity";

/** New password for one person (shown once). It's their sign-in, so it applies to every company they belong to. */
export const POST = platformApi<{ params: Promise<{ id: string; uid: string }> }>(async (_req, admin, { params }) => {
  const { id: raw, uid } = await params;
  const id = Number(raw);
  const M = schema.teamMembers;
  const [m] = await db.select().from(M).where(and(eq(M.tenantId, id), eq(M.id, uid), eq(M.canLogin, true)));
  if (!m?.userId) throw new HttpError(404, "Person not found, or they don't have sign-in switched on.");
  const [u] = await db.select({ email: schema.users.email }).from(schema.users).where(eq(schema.users.id, m.userId));
  const password = await resetUserPassword(m.userId);
  await audit(admin.name, "Reset password", id, `${m.name} <${u.email}>`);
  return NextResponse.json({ password, email: u.email, name: m.name });
});
