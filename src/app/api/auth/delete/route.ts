import { NextRequest, NextResponse } from "next/server";
import { audit, clearFailures, clientIp, recordFailure, throttle } from "@/lib/auth";
import { deleteAccount, deletionPlan } from "@/lib/account";
import { HttpError } from "@/lib/errors";
import { userByEmail } from "@/lib/identity";
import { verifyPassword } from "@/lib/password";
import { USER_COOKIE } from "@/lib/session";

/**
 * "Delete account" in the phone app. Asks for the email and password rather than a session, so it also works
 * for someone whose company's licence has stopped.
 *   { email, password }                          -> what would be deleted (nothing is changed)
 *   { email, password, confirm: true, companies } -> deletes it; `companies` = ids of the companies shown as deleted
 */
export async function POST(req: NextRequest) {
  const b = (await req.json().catch(() => null)) ?? {};
  const email = String(b.email ?? "").trim().toLowerCase();
  const key = `u:${clientIp(req)}:${email}`; // shared with sign-in
  const wait = throttle(key);
  if (wait) return NextResponse.json({ error: `Too many attempts. Try again in ${wait} minutes.` }, { status: 429 });
  try {
    const u = await userByEmail(email);
    if (!verifyPassword(String(b.password ?? ""), u?.passwordHash) || !u) {
      recordFailure(key);
      throw new HttpError(400, "That password isn't right.");
    }
    clearFailures(key);
    if (b.confirm !== true) return NextResponse.json(await deletionPlan(u.id));
    const plan = await deleteAccount(u.id, Array.isArray(b.companies) ? b.companies.map(Number) : []);
    // No name or email here: the person asked for those to be gone.
    for (const d of plan.deletes) await audit("Account owner", "Deleted their account and company", null, `${d.name} (licence ${d.id})`);
    for (const l of plan.leaves) await audit("Account owner", "Deleted their own account", l.id);
    const res = NextResponse.json({ ok: true });
    res.cookies.delete(USER_COOKIE);
    return res;
  } catch (e) {
    if (e instanceof HttpError) return NextResponse.json({ error: e.message }, { status: e.status });
    console.error(e);
    return NextResponse.json({ error: "Something went wrong. Try again." }, { status: 500 });
  }
}
