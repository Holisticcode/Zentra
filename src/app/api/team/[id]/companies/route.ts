import { NextRequest, NextResponse } from "next/server";
import { audit, can, getMe, HttpError } from "@/lib/auth";
import { listCompanyAccess, setCompanyAccess } from "@/lib/access";

// Spans several companies, so it can't run inside one company's request (tenantApi);
// each company is opened separately inside lib/access.
type Ctx = { params: Promise<{ id: string }> };

async function guard() {
  const me = await getMe();
  if (!me) return { res: NextResponse.json({ error: "Sign in required" }, { status: 401 }) };
  if (!can(me, "cfg_employees", 2)) return { res: NextResponse.json({ error: "Your role doesn't include this. Ask your admin." }, { status: 403 }) };
  return { me };
}
const fail = (e: unknown) => {
  if (e instanceof HttpError) return NextResponse.json({ error: e.message }, { status: e.status });
  console.error(e);
  return NextResponse.json({ error: "Something went wrong." }, { status: 500 });
};

export async function GET(_req: NextRequest, { params }: Ctx) {
  const g = await guard(); if (g.res) return g.res;
  try { return NextResponse.json(await listCompanyAccess(g.me, (await params).id)); } catch (e) { return fail(e); }
}

export async function POST(req: NextRequest, { params }: Ctx) {
  const g = await guard(); if (g.res) return g.res;
  try {
    const b = await req.json();
    const access = typeof b.access === "string" && b.access ? b.access : null;
    const id = (await params).id;
    await setCompanyAccess(g.me, id, Number(b.tenantId), access);
    const r = await listCompanyAccess(g.me, id);
    await audit(g.me.name, access ? "Gave company access" : "Removed company access", Number(b.tenantId), `${r.person} (from ${g.me.tenant.name})`);
    return NextResponse.json(r);
  } catch (e) { return fail(e); }
}
