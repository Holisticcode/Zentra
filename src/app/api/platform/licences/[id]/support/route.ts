import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { HttpError, audit, platformApi, setUserCookie } from "@/lib/auth";

/** Opens the company's workspace as platform support for 2 hours. Logged in the licence's activity. */
export const POST = platformApi<{ params: Promise<{ id: string }> }>(async (_req, admin, { params }) => {
  const id = Number((await params).id);
  const [t] = await db.select().from(schema.tenants).where(eq(schema.tenants.id, id));
  if (!t) throw new HttpError(404, "Licence not found");
  const [a] = await db.select().from(schema.platformAdmins).where(eq(schema.platformAdmins.id, admin.id));
  await audit(admin.name, "Opened workspace as support", id);
  const res = NextResponse.json({ ok: true });
  await setUserCookie(res, { tid: id, uid: null, imp: admin.id, v: a.sessionVersion }, 2 * 3600);
  return res;
});
