import { NextRequest, NextResponse } from "next/server";
import { eq, sql } from "drizzle-orm";
import { asSystem, db, schema } from "@/db";
import { audit, clearFailures, clientIp, recordFailure, setPlatformCookie, throttle } from "@/lib/auth";
import { verifyPassword } from "@/lib/password";

export async function POST(req: NextRequest) {
  const { email, password } = await req.json().catch(() => ({}));
  const addr = String(email ?? "").trim().toLowerCase();
  const key = `p:${clientIp(req)}:${addr}`;
  const wait = throttle(key);
  if (wait) return NextResponse.json({ error: `Too many attempts. Try again in ${wait} minutes.` }, { status: 429 });
  const A = schema.platformAdmins;
  const [a] = await asSystem(() => db.select().from(A).where(sql`lower(${A.email}) = ${addr}`));
  if (!a || !a.active || !verifyPassword(String(password ?? ""), a.passwordHash)) {
    recordFailure(key);
    return NextResponse.json({ error: "That email and password don't match." }, { status: 401 });
  }
  clearFailures(key);
  await asSystem(() => db.update(A).set({ lastLoginAt: new Date() }).where(eq(A.id, a.id)));
  await audit(a.name, "Signed in to the platform console", null, clientIp(req));
  const res = NextResponse.json({ ok: true });
  await setPlatformCookie(res, { aid: a.id, v: a.sessionVersion });
  return res;
}
