import { NextResponse } from "next/server";
import { and, eq, sql } from "drizzle-orm";
import { db, schema, withTenant } from "@/db";
import { HttpError, audit, platformApi } from "@/lib/auth";
import { findOrCreateUser } from "@/lib/identity";
import { adminPasswordProblem } from "@/lib/password";

type Ctx = { params: Promise<{ id: string }> };

/** Add an owner to a company. An email that already signs in to Zentra is linked (no new password). */
export const POST = platformApi<Ctx>(async (req, admin, { params }) => {
  const id = Number((await params).id);
  const [t] = await db.select().from(schema.tenants).where(eq(schema.tenants.id, id));
  if (!t) throw new HttpError(404, "Licence not found");
  const b = await req.json();
  const name = String(b.name ?? "").trim(), email = String(b.email ?? "").trim().toLowerCase();
  if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError(400, "Add a name and a valid email.");
  const chosen = typeof b.password === "string" && b.password ? b.password : null;
  if (chosen) { const p = adminPasswordProblem(chosen); if (p) throw new HttpError(400, p); }
  const M = schema.teamMembers;
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(M).where(sql`${M.tenantId} = ${id} and ${M.canLogin}`);
  if (n >= t.maxUsers) throw new HttpError(400, `All ${t.maxUsers} logins on this licence are in use. Raise the user limit first.`);
  const login = await findOrCreateUser(email, name, chosen);
  const [dup] = await db.select({ id: M.id }).from(M).where(and(eq(M.tenantId, id), eq(M.userId, login.user.id)));
  if (dup) throw new HttpError(400, "That person is already in this company. Change their access from the company's Employees page.");
  await withTenant(id, () => db.insert(M).values({ name, email, role: "owner", canLogin: true, userId: login.user.id, color: "#5B47E0" }));
  await audit(admin.name, login.password ? "Added owner login" : "Linked existing sign-in as owner", id, `${name} <${email}>`);
  return NextResponse.json({ password: login.password, email });
});
