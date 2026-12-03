import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { asSystem, db, schema } from "@/db";
import { appSession, getMe, isApp, setUserCookie } from "@/lib/auth";

/** Open another company you belong to. Everything you see afterwards is that company's only. */
export async function POST(req: NextRequest) {
  const me = await getMe();
  if (!me) return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  if (!me.userId) return NextResponse.json({ error: "Support sessions stay in one company." }, { status: 400 });
  const { tenantId } = await req.json().catch(() => ({}));
  const target = me.companies.find((c) => c.id === Number(tenantId));
  if (!target) return NextResponse.json({ error: "You don't have access to that company." }, { status: 403 });
  if (target.blocked) return NextResponse.json({ error: `${target.name}'s licence isn't active. Contact your Zentra provider.` }, { status: 403 });
  const [u] = await asSystem(() => db.update(schema.users).set({ lastTenantId: target.id }).where(eq(schema.users.id, me.userId!)).returning());
  const tok = { tid: target.id, uid: u.id, v: u.sessionVersion };
  if (isApp(req)) return NextResponse.json({ ok: true, name: target.name, token: await appSession(tok) });
  const res = NextResponse.json({ ok: true, name: target.name });
  await setUserCookie(res, tok);
  return res;
}
