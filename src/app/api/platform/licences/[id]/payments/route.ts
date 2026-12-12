import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { HttpError, audit, platformApi } from "@/lib/auth";
import { FREQUENCIES, isFrequency, recordManualPayment } from "@/lib/billing";

type Ctx = { params: Promise<{ id: string }> };

/** A platform admin records a payment received outside Razorpay (bank transfer, cash, UPI). It renews the licence. */
export const POST = platformApi<Ctx>(async (req, admin, { params }) => {
  const id = Number((await params).id);
  const [t] = Number.isInteger(id) ? await db.select().from(schema.tenants).where(eq(schema.tenants.id, id)) : [];
  if (!t) throw new HttpError(404, "Licence not found");
  const b = await req.json();
  const custom = b.frequency === "custom";
  if (!custom && !isFrequency(b.frequency)) throw new HttpError(400, "Pick the period this payment covers.");
  const amount = Number(b.amount);
  if (!(amount >= 0)) throw new HttpError(400, "Enter the amount received.");
  const method = ["bank", "cash", "upi", "other"].includes(String(b.method)) ? String(b.method) : "bank";
  const paidOn = /^\d{4}-\d{2}-\d{2}$/.test(String(b.paidOn ?? "")) ? String(b.paidOn) : undefined;
  const p = await recordManualPayment(t, {
    frequency: b.frequency, customUntil: custom ? String(b.customUntil ?? "") : undefined, amount, method, paidOn, by: admin.name, includesOneTime: b.includesOneTime === true,
    reference: b.reference ? String(b.reference).slice(0, 200) : undefined, note: b.note ? String(b.note).slice(0, 500) : undefined,
  });
  await audit(admin.name, "Recorded a payment", t.id, (custom ? "Custom dates" : FREQUENCIES[b.frequency as keyof typeof FREQUENCIES].label) + " " + amount.toFixed(2) + " " + t.billingCurrency + " by " + method + (p?.periodTo ? ", now valid until " + p.periodTo : ""));
  return NextResponse.json({ ok: true, validUntil: p?.periodTo ?? null });
});
