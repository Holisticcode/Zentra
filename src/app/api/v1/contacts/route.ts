import { NextResponse } from "next/server";
import { db, schema } from "@/db";
import { v1Api } from "@/lib/apikeys";
import { phoneOrEmail } from "@/lib/calls";
import { HttpError } from "@/lib/errors";

/** GET ?phone= or ?email= — look up a lead (e.g. so a calling agent can greet them by name). */
export const GET = v1Api(async (req) => {
  const q = { phone: req.nextUrl.searchParams.get("phone"), email: req.nextUrl.searchParams.get("email") };
  const where = phoneOrEmail(q);
  if (!where) throw new HttpError(400, "Pass ?phone= or ?email=");
  const rows = await db.query.contacts.findMany({
    where, limit: 5,
    columns: { id: true, fullName: true, email: true, phone: true, stage: true, course: true, nextFollowUp: true, callAttempts: true, createdAt: true, source: true },
    with: { owner: { columns: { name: true, email: true } } },
  });
  void schema;
  return NextResponse.json(rows);
});
