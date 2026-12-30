import { NextRequest, NextResponse } from "next/server";
import { and, count, eq } from "drizzle-orm";
import { asSystem, db, schema } from "@/db";
import { audit, getMe } from "@/lib/auth";
import { HttpError } from "@/lib/errors";
import { createLicence } from "@/lib/provision";

const MAX_PER_OWNER = Number(process.env.MAX_COMPANIES_PER_OWNER || 10);

/**
 * An owner creates another company. It shares nothing with the others: its own employees, leads,
 * messages and settings. Its licence copies the current company's plan, user limit and end date
 * (the platform admin can change or pause it). The owner signs in with the same email and password.
 */
export async function POST(req: NextRequest) {
  const me = await getMe();
  if (!me) return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  try {
    if (me.role !== "owner" || !me.userId || me.support) throw new HttpError(403, "Only a company owner can create companies.");
    const b = await req.json();
    const name = String(b.name ?? "").trim();
    if (!name) throw new HttpError(400, "Add the company name.");
    const [u] = await asSystem(() => db.select().from(schema.users).where(eq(schema.users.id, me.userId!)));
    const [{ n }] = await asSystem(() => db.select({ n: count() }).from(schema.teamMembers).where(and(eq(schema.teamMembers.userId, me.userId!), eq(schema.teamMembers.role, "owner"))));
    if (n >= MAX_PER_OWNER) throw new HttpError(400, `You already own ${n} companies, the most allowed. Ask your Zentra provider for more.`);
    const [cur] = await asSystem(() => db.select({ selfSignup: schema.tenants.selfSignup }).from(schema.tenants).where(eq(schema.tenants.id, me.tenant.id)));
    const { tenant } = await createLicence({
      name, country: String(b.country || me.tenant.country || "Australia"), plan: me.tenant.plan, maxUsers: me.tenant.maxUsers,
      validUntil: me.tenant.validUntil, notes: `Created by ${me.name} from ${me.tenant.name}`, ownerName: me.name, ownerEmail: u.email,
      selfSignup: cur.selfSignup, samePerson: true,
    });
    await audit(me.name, "Created company", tenant.id, `from ${me.tenant.name}`);
    return NextResponse.json({ id: tenant.id, name: tenant.name });
  } catch (e) {
    if (e instanceof HttpError) return NextResponse.json({ error: e.message }, { status: e.status });
    console.error(e);
    return NextResponse.json({ error: "Something went wrong." }, { status: 500 });
  }
}
