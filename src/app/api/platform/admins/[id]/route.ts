import { NextResponse } from "next/server";
import { and, count, eq, ne, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { HttpError, audit, platformApi } from "@/lib/auth";
import { generatePassword, hashPassword } from "@/lib/password";

const A = schema.platformAdmins;
type Ctx = { params: Promise<{ id: string }> };

async function load(params: Ctx["params"]) {
  const [a] = await db.select().from(A).where(eq(A.id, (await params).id));
  if (!a) throw new HttpError(404, "Admin not found");
  return a;
}

/** { active } switches access on/off; { resetPassword: true } issues a new one-time password. */
export const PATCH = platformApi<Ctx>(async (req, admin, { params }) => {
  const a = await load(params);
  const b = await req.json();
  if (b.resetPassword) {
    const password = generatePassword();
    await db.update(A).set({ passwordHash: hashPassword(password), sessionVersion: sql`${A.sessionVersion} + 1` }).where(eq(A.id, a.id));
    await audit(admin.name, "Reset platform admin password", null, a.email);
    return NextResponse.json({ password, email: a.email, name: a.name });
  }
  if (typeof b.active === "boolean") {
    if (a.id === admin.id && !b.active) throw new HttpError(400, "You can't switch off your own access.");
    if (!b.active) {
      const [{ n }] = await db.select({ n: count() }).from(A).where(and(eq(A.active, true), ne(A.id, a.id)));
      if (n === 0) throw new HttpError(400, "Keep at least one active platform admin.");
    }
    await db.update(A).set({ active: b.active, sessionVersion: sql`${A.sessionVersion} + 1` }).where(eq(A.id, a.id));
    await audit(admin.name, b.active ? "Re-activated platform admin" : "Switched off platform admin", null, a.email);
  }
  return NextResponse.json({ ok: true });
});
