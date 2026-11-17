import { NextResponse } from "next/server";
import { getMe } from "@/lib/auth";

/** Who is signed in, the company open now, and the companies they can switch to. */
export async function GET() {
  const me = await getMe();
  if (!me) return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  return NextResponse.json({
    name: me.name, email: me.email, role: me.roleName, perms: me.perms,
    company: { id: me.tenant.id, name: me.tenant.name }, companies: me.companies,
  });
}
