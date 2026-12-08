// Licence billing: what each company pays, Razorpay payment links, and renewing a licence once it is paid.
// Everything here runs inside asSystem (platform context). Payments are platform data, never company data.
import crypto from "node:crypto";
import { and, eq, ne } from "drizzle-orm";
import { db, schema } from "@/db";
import { GRACE_DAYS, daysLeft, todayISO } from "./licence";
import { HttpError } from "./errors";

const P = schema.licencePayments, T = schema.tenants;
export type Tenant = typeof T.$inferSelect;

export const FREQUENCIES = {
  monthly: { label: "Monthly", months: 1, price: "priceMonthly" },
  quarterly: { label: "Quarterly", months: 3, price: "priceQuarterly" },
  yearly: { label: "Yearly", months: 12, price: "priceYearly" },
  five_year: { label: "Every 5 years", months: 60, price: "priceFiveYear" },
} as const;
export type Frequency = keyof typeof FREQUENCIES;
export const isFrequency = (v: unknown): v is Frequency => typeof v === "string" && Object.prototype.hasOwnProperty.call(FREQUENCIES, v);

/** The price this company pays for a frequency, or null when none is set. */
export function priceFor(t: Tenant, f: Frequency): number | null {
  const v = t[FREQUENCIES[f].price];
  return v === null || v === undefined || v === "" ? null : Number(v);
}

/** The one-time cost still waiting to be paid (0 when none is set or it has been paid). */
export const oneTimeDue = (t: Tenant) => (!t.oneTimePaid && t.oneTimeCost && Number(t.oneTimeCost) > 0 ? Number(t.oneTimeCost) : 0);

const appUrl = () => (process.env.APP_URL || "").replace(/\/$/, "");
/** The company's own payment page. Nobody has to sign in to open it (a stopped workspace can't sign in). */
export const payUrl = (t: { publicId: string }) => appUrl() + "/pay/" + t.publicId;

/** Months added to a date; the day is kept where it can (31 Jan + 1 month = 28 Feb). */
function plusMonths(iso: string, months: number) {
  const d = new Date(iso + "T00:00:00Z");
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + months);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, last));
  return d.toISOString().slice(0, 10);
}

// ------------------------------------------------------------------ Razorpay
// Payment Links: we make a link per payment, send the customer to its hosted page, and ask Razorpay whether it was paid.
// The test or live mode follows the key (rzp_test_... or rzp_live_...), so there is no separate switch.
export const gatewayReady = () => !!(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET);

async function rz<R>(path: string, init: RequestInit = {}): Promise<R> {
  const auth = Buffer.from((process.env.RAZORPAY_KEY_ID || "") + ":" + (process.env.RAZORPAY_KEY_SECRET || "")).toString("base64");
  const r = await fetch("https://api.razorpay.com/v1" + path, {
    ...init,
    cache: "no-store",
    headers: { "content-type": "application/json", authorization: "Basic " + auth },
  });
  const j = (await r.json().catch(() => ({}))) as { error?: { description?: string } };
  if (!r.ok) throw new HttpError(502, "Razorpay said: " + String(j.error?.description || r.status));
  return j as R;
}

/** Starts a payment for one frequency: saves a pending payment and returns Razorpay's hosted payment page. */
export async function createPaymentLink(t: Tenant, freq: Frequency | "one_time", who: { name: string; email: string; phone: string }) {
  const only = freq === "one_time"; // paying just the one-time cost, no licence period
  const base = only ? 0 : priceFor(t, freq as Frequency);
  if (!only && (!base || base <= 0)) throw new HttpError(400, "That option isn't available for this company. Ask your provider.");
  const oneTime = oneTimeDue(t);
  if (only && oneTime <= 0) throw new HttpError(400, "There is no one-time cost to pay.");
  const price = (base ?? 0) + oneTime; // the first payment carries the one-time cost
  const email = who.email.trim();
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError(400, "That email address doesn't look right.");
  const digits = who.phone.replace(/\D/g, "");
  // Our own id for this payment. It goes to Razorpay as the reference_id and comes back in the webhook.
  const linkId = "zl_" + crypto.randomBytes(8).toString("hex");
  const { months, label } = only ? { months: 0, label: "one-time cost" } : FREQUENCIES[freq as Frequency];
  await db.insert(P).values({ licenceId: t.id, frequency: freq, months, amount: price.toFixed(2), oneTimeAmount: oneTime.toFixed(2), currency: t.billingCurrency, method: "razorpay", status: "pending", linkId });
  const customer: Record<string, string> = { name: (who.name.trim() || t.name).slice(0, 100) };
  if (email) customer.email = email;
  if (digits.length >= 10) customer.contact = "+91" + digits.slice(-10);
  const body = {
    amount: Math.round(price * 100), // paise (or the smallest unit of the currency)
    currency: t.billingCurrency,
    accept_partial: false,
    reference_id: linkId,
    description: ("Zentra licence, " + t.name + ", " + label + (oneTime ? " + " + (t.oneTimeLabel || "one-time cost") : "")).slice(0, 2000),
    customer,
    notify: { sms: false, email: false },
    reminder_enable: false,
    callback_url: appUrl() + "/pay/" + t.publicId + "?link=" + linkId,
    callback_method: "get",
  };
  try {
    const r = await rz<{ id?: string; short_url?: string }>("/payment_links", { method: "POST", body: JSON.stringify(body) });
    if (!r.id || !r.short_url) throw new HttpError(502, "Razorpay didn't return a payment link.");
    // reference keeps Razorpay's own link id (plink_...), which we need to ask whether it was paid.
    await db.update(P).set({ linkUrl: r.short_url, reference: r.id }).where(eq(P.linkId, linkId));
    return { url: r.short_url, linkId };
  } catch (e) {
    await db.delete(P).where(and(eq(P.linkId, linkId), eq(P.status, "pending")));
    throw e;
  }
}

/**
 * Asks Razorpay whether a link we made has been paid, and renews the licence if so. The webhook and the page the
 * customer returns to both call this, so we never trust a request's own claim that it was paid.
 */
export async function confirmLink(linkId: string) {
  const [p] = await db.select().from(P).where(eq(P.linkId, linkId));
  if (!p) return null;
  if (p.status === "paid" || !p.reference) return p;
  const l = await rz<{ status?: string; amount_paid?: number }>("/payment_links/" + encodeURIComponent(p.reference));
  const need = Math.round(Number(p.amount) * 100);
  const paid = l.status === "paid" || (Number(l.amount_paid ?? 0) > 0 && Number(l.amount_paid) >= need);
  return paid ? applyPayment(p.id) : p;
}

/** Razorpay signs the raw body: hex(HMAC-SHA256(webhook secret, body)). The webhook secret is set in the Razorpay dashboard. */
export function webhookValid(raw: string, signature: string | null) {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
  if (!secret || !signature) return false;
  const want = Buffer.from(crypto.createHmac("sha256", secret).update(raw).digest("hex"));
  const got = Buffer.from(signature);
  return want.length === got.length && crypto.timingSafeEqual(want, got);
}

// ------------------------------------------------------------------ renewing
/**
 * Marks a payment paid and renews the licence. Safe to call twice (a repeated webhook): only the call that flips the
 * payment from pending to paid extends the licence. The new period starts at the old valid-until date, so the 1st of
 * the month stays the 1st; a licence that has already stopped starts again from today.
 */
export async function applyPayment(paymentId: string, paidOn?: string) {
  const [p0] = await db.select().from(P).where(eq(P.id, paymentId));
  if (!p0) return null;
  const [t] = await db.select().from(T).where(eq(T.id, p0.licenceId));
  if (!t) return null;
  // A one-time-only payment (months = 0) doesn't move the valid-until date.
  const from = daysLeft(t.validUntil) > -GRACE_DAYS ? t.validUntil : todayISO();
  const to = p0.months > 0 ? plusMonths(from, p0.months) : t.validUntil;
  const [p] = await db.update(P)
    .set({ status: "paid", paidAt: paidOn ? new Date(paidOn + "T12:00:00Z") : new Date(), periodFrom: from, periodTo: to })
    .where(and(eq(P.id, paymentId), ne(P.status, "paid")))
    .returning();
  if (!p) return p0;
  await db.update(T).set({ ...(p0.months > 0 ? { validUntil: to, billingFrequency: p.frequency } : {}), ...(Number(p.oneTimeAmount) > 0 ? { oneTimePaid: true } : {}) }).where(eq(T.id, t.id));
  return p;
}

/** A payment received outside Razorpay (bank transfer, cash, UPI): recorded by a platform admin, and renews the licence. */
export async function recordManualPayment(t: Tenant, x: { frequency: Frequency; amount: number; method: string; reference?: string; note?: string; paidOn?: string; by: string; includesOneTime?: boolean }) {
  const oneTime = x.includesOneTime ? oneTimeDue(t) : 0;
  const [row] = await db.insert(P).values({
    licenceId: t.id, frequency: x.frequency, months: FREQUENCIES[x.frequency].months, amount: x.amount.toFixed(2), oneTimeAmount: oneTime.toFixed(2), currency: t.billingCurrency,
    method: x.method, status: "pending", reference: x.reference?.trim() || null, note: x.note?.trim() || null, recordedBy: x.by,
  }).returning();
  return applyPayment(row.id, x.paidOn);
}
