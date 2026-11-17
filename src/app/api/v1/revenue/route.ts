import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { v1Api } from "@/lib/apikeys";
import { phoneOrEmail } from "@/lib/calls";
import { HttpError } from "@/lib/errors";

/** POST a payment/revenue entry (e.g. from your billing or student system). Re-sending the same reference updates it. */
export const POST = v1Api(async (req) => {
  const b = await req.json().catch(() => null);
  if (!b) throw new HttpError(400, "Send JSON");
  const amount = Number(b.amount);
  if (!Number.isFinite(amount)) throw new HttpError(400, "amount must be a number.");
  const receivedOn = String(b.receivedOn ?? new Date().toISOString().slice(0, 10)).slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(receivedOn)) throw new HttpError(400, "receivedOn must be YYYY-MM-DD.");
  let contactId: string | null = b.contactId ?? null;
  let memberId: string | null = null;
  const C = schema.contacts;
  if (!contactId && (b.email || b.phone)) {
    const [c] = await db.select({ id: C.id, ownerId: C.ownerId }).from(C).where(phoneOrEmail(b)).limit(1);
    contactId = c?.id ?? null; memberId = c?.ownerId ?? null;
  }
  const R = schema.revenue;
  const values = { amount: amount.toFixed(2), currency: b.currency ?? null, receivedOn, contactId, memberId, source: String(b.source || "integration").slice(0, 40), reference: b.reference ? String(b.reference) : null, note: b.note ?? null };
  if (values.reference) {
    const [dup] = await db.select({ id: R.id }).from(R).where(and(eq(R.source, values.source), eq(R.reference, values.reference)));
    if (dup) { await db.update(R).set(values).where(eq(R.id, dup.id)); return NextResponse.json({ id: dup.id, contactId, updated: true }); }
  }
  const [row] = await db.insert(R).values(values).returning({ id: R.id });
  if (contactId) await db.insert(schema.activities).values({ contactId, type: "field", actor: "Integration", title: `Payment received · ${values.currency ?? ""} ${values.amount}`.replace("  ", " "), detail: values.reference });
  return NextResponse.json({ id: row.id, contactId, updated: false }, { status: 201 });
});
