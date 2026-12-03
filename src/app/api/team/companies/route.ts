import { NextResponse } from "next/server";
import { can, getMe } from "@/lib/auth";
import { listManagedCompanies } from "@/lib/access";

// Your other companies, to choose where a new employee can sign in. Spans companies, so not tenantApi.
export async function GET() {
  const me = await getMe();
  if (!me) return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  if (!can(me, "cfg_employees", 2)) return NextResponse.json({ error: "Your role doesn't include this. Ask your admin." }, { status: 403 });
  return NextResponse.json({ companies: await listManagedCompanies(me) });
}
