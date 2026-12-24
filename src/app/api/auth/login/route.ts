import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { asSystem, db, schema } from "@/db";
import { appSession, clearFailures, clientIp, companiesOf, isApp, recordFailure, setUserCookie, throttle } from "@/lib/auth";
import { verifyPassword } from "@/lib/password";
import { licenceState } from "@/lib/licence";
import { payUrl } from "@/lib/billing";

/** One sign-in for every company the person belongs to; opens the one they used last. */
export async function POST(req: NextRequest) {
  const { email, password } = await req.json().catch(() => ({}));
  const addr = String(email ?? "").trim().toLowerCase();
  const key = `u:${clientIp(req)}:${addr}`;
  const wait = throttle(key);
  if (wait) return NextResponse.json({ error: `Too many attempts. Try again in ${wait} minutes.` }, { status: 429 });

  const U = schema.users;
  const result = await asSystem(async () => {
    const [u] = await db.select().from(U).where(eq(U.email, addr)).limit(1);
    if (!u || !verifyPassword(String(password ?? ""), u.passwordHash)) return { error: "That email and password don't match.", status: 401 } as const;
    const companies = await companiesOf(u.id);
    if (!companies.length) return { error: "Your sign-in isn't part of any company right now. Ask your admin.", status: 403, authed: true } as const;
    const open = companies.filter((c) => !c.blocked);
    const pick = open.find((c) => c.id === u.lastTenantId) ?? open[0];
    if (!pick) {
      const [t] = await db.select().from(schema.tenants).where(eq(schema.tenants.id, companies[0].id));
      const lic = licenceState(t);
      const pay = payUrl(t);
      return { status: 403, authed: true, pay: lic.status === "suspended" ? "" : pay, error: lic.status === "suspended"
        ? `${t.name}'s workspace is paused. Contact your Zentra provider.`
        : `${t.name}'s Zentra payment is overdue and the workspace has stopped. Please complete the payment to enjoy the services again: ${pay}` } as const;
    }
    await db.update(U).set({ lastLoginAt: new Date(), lastTenantId: pick.id }).where(eq(U.id, u.id));
    await db.update(schema.teamMembers).set({ lastLoginAt: new Date() }).where(eq(schema.teamMembers.userId, u.id));
    return { user: u, tenantId: pick.id };
  });

  if ("error" in result) {
    if (!("authed" in result)) recordFailure(key); else clearFailures(key);
    return NextResponse.json({ error: result.error, pay: "pay" in result ? result.pay : undefined }, { status: result.status });
  }
  clearFailures(key);
  const tok = { tid: result.tenantId, uid: result.user.id, v: result.user.sessionVersion };
  // The phone app keeps the session itself (in the device's secure storage) instead of a cookie.
  if (isApp(req)) return NextResponse.json({ ok: true, token: await appSession(tok) });
  const res = NextResponse.json({ ok: true });
  await setUserCookie(res, tok);
  return res;
}
