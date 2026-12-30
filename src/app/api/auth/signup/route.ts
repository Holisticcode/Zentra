import { NextRequest, NextResponse } from "next/server";
import { appSession, audit, clientIp, isApp, recordFailure, setUserCookie, throttle } from "@/lib/auth";
import { signUp } from "@/lib/account";
import { HttpError } from "@/lib/errors";

/** "Create account" in the phone app: a new company on a free trial, signed in straight away. */
export async function POST(req: NextRequest) {
  const key = `signup:${clientIp(req)}`;
  const wait = throttle(key);
  if (wait) return NextResponse.json({ error: `Too many attempts. Try again in ${wait} minutes.` }, { status: 429 });
  recordFailure(key); // every attempt counts, so nobody can create accounts (or test emails) in bulk
  try {
    const { tenant, user } = await signUp((await req.json().catch(() => null)) ?? {});
    await audit("Phone app", "Signed up", tenant.id, `${tenant.name} · trial until ${tenant.validUntil}`);
    const tok = { tid: tenant.id, uid: user.id, v: user.sessionVersion };
    if (isApp(req)) return NextResponse.json({ ok: true, token: await appSession(tok) });
    const res = NextResponse.json({ ok: true });
    await setUserCookie(res, tok);
    return res;
  } catch (e) {
    if (e instanceof HttpError) return NextResponse.json({ error: e.message }, { status: e.status });
    console.error(e);
    return NextResponse.json({ error: "Something went wrong. Try again." }, { status: 500 });
  }
}
