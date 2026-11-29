import { NextResponse } from "next/server";
import { eq, sql } from "drizzle-orm";
import { asPlatform, db, schema } from "@/db";
import { HttpError, setUserCookie, tenantApi } from "@/lib/auth";
import { passwordProblem, verifyPassword } from "@/lib/password";
import { passwordColumns } from "@/lib/identity";

/** Change your own password (used for every company you sign in to). Signs you out everywhere else. */
export const POST = tenantApi(async (req, me) => {
  if (!me.userId) throw new HttpError(400, "Support sessions don't have a password here.");
  const { current, next } = await req.json();
  const U = schema.users;
  const [u] = await asPlatform(() => db.select().from(U).where(eq(U.id, me.userId!)));
  if (!u || !verifyPassword(String(current ?? ""), u.passwordHash)) throw new HttpError(400, "Your current password isn't right.");
  const problem = passwordProblem(next);
  if (problem) throw new HttpError(400, problem);
  const [r] = await asPlatform(() => db.update(U).set({ ...passwordColumns(next), sessionVersion: sql`${U.sessionVersion} + 1` })
    .where(eq(U.id, u.id)).returning({ v: U.sessionVersion }));
  const res = NextResponse.json({ ok: true });
  await setUserCookie(res, { tid: me.tenant.id, uid: u.id, v: r.v });
  return res;
});
