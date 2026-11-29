import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { HttpError, audit, platformApi } from "@/lib/auth";
import { resetUserPassword, revealUserPassword } from "@/lib/identity";
import { adminPasswordProblem } from "@/lib/password";

type Ctx = { params: Promise<{ id: string; uid: string }> };

async function person(params: Ctx["params"]) {
  const { id: raw, uid } = await params;
  const id = Number(raw);
  const M = schema.teamMembers;
  const [m] = await db.select().from(M).where(and(eq(M.tenantId, id), eq(M.id, uid), eq(M.canLogin, true)));
  if (!m?.userId) throw new HttpError(404, "Person not found, or they don't have sign-in switched on.");
  const [u] = await db.select({ email: schema.users.email }).from(schema.users).where(eq(schema.users.id, m.userId));
  return { id, m, userId: m.userId, email: u.email };
}

/** Shows the person's current password (platform admins only; every view is logged). */
export const GET = platformApi<Ctx>(async (_req, admin, { params }) => {
  const p = await person(params);
  const password = await revealUserPassword(p.userId);
  if (!password) throw new HttpError(404, "This password was set before passwords could be shown. Set a new one with the key button; you can type the one they already use if you know it.");
  await audit(admin.name, "Viewed password", p.id, `${p.m.name} <${p.email}>`);
  return NextResponse.json({ password, email: p.email, name: p.m.name });
});

/**
 * Sets a new password: the one typed (e.g. "Welcome 123"), or a generated one when none is given.
 * It's their sign-in, so it applies to every company they belong to, and signs them out.
 */
export const POST = platformApi<Ctx>(async (req, admin, { params }) => {
  const p = await person(params);
  const b = await req.json().catch(() => ({}));
  const chosen = typeof b.password === "string" && b.password ? b.password : null;
  if (chosen) { const problem = adminPasswordProblem(chosen); if (problem) throw new HttpError(400, problem); }
  const password = await resetUserPassword(p.userId, chosen);
  await audit(admin.name, chosen ? "Set password" : "Reset password", p.id, `${p.m.name} <${p.email}>`);
  return NextResponse.json({ password, email: p.email, name: p.m.name });
});
