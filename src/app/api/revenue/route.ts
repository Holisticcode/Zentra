import { NextResponse } from "next/server";
import { and, desc, eq, gte, lt } from "drizzle-orm";
import { db, schema } from "@/db";
import { HttpError, tenantApi } from "@/lib/auth";
import { monthBounds, monthKey } from "@/lib/analytics";

const R = schema.revenue, C = schema.contacts, M = schema.teamMembers;
export const GET = tenantApi(async (req) => {
  const b = monthBounds(req.nextUrl.searchParams.get("period") || monthKey());
  return NextResponse.json(await db.select({ r: R, contactName: C.fullName, memberName: M.name }).from(R)
    .leftJoin(C, eq(C.id, R.contactId)).leftJoin(M, eq(M.id, R.memberId))
    .where(and(gte(R.receivedOn, b.startLocal), lt(R.receivedOn, b.endLocal))).orderBy(desc(R.receivedOn)).limit(500));
});
/** Manual entry until the billing integration is connected. */
export const POST = tenantApi(async (req) => {
  const b = await req.json();
  const amount = Number(b.amount);
  if (!Number.isFinite(amount) || amount === 0) throw new HttpError(400, "Enter an amount.");
  const receivedOn = String(b.receivedOn || new Date().toISOString().slice(0, 10));
  if (!/^\d{4}-\d{2}-\d{2}$/.test(receivedOn)) throw new HttpError(400, "Pick a date.");
  const [row] = await db.insert(R).values({ amount: amount.toFixed(2), receivedOn, contactId: b.contactId || null, memberId: b.memberId || null, note: b.note || null, reference: b.reference || null, source: "manual" }).returning();
  return NextResponse.json(row);
}, { perm: ["forecasts", 2] });
export const DELETE = tenantApi(async (req) => {
  const id = req.nextUrl.searchParams.get("id");
  if (id) await db.delete(R).where(eq(R.id, id));
  return NextResponse.json({ ok: true });
}, { perm: ["forecasts", 2] });
