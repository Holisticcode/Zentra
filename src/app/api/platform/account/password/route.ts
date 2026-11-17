import { NextResponse } from "next/server";
import { eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { HttpError, audit, platformApi, setPlatformCookie } from "@/lib/auth";
import { hashPassword, passwordProblem, verifyPassword } from "@/lib/password";

export const POST = platformApi(async (req, admin) => {
  const { current, next } = await req.json();
  const A = schema.platformAdmins;
  const [a] = await db.select().from(A).where(eq(A.id, admin.id));
  if (!verifyPassword(String(current ?? ""), a.passwordHash)) throw new HttpError(400, "Your current password isn't right.");
  const problem = passwordProblem(next);
  if (problem) throw new HttpError(400, problem);
  const [u] = await db.update(A).set({ passwordHash: hashPassword(next), sessionVersion: sql`${A.sessionVersion} + 1` }).where(eq(A.id, a.id)).returning({ v: A.sessionVersion });
  await audit(admin.name, "Changed own password", null);
  const res = NextResponse.json({ ok: true });
  await setPlatformCookie(res, { aid: a.id, v: u.v });
  return res;
});
