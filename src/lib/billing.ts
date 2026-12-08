// Licence billing: what each company pays, Cashfree payment links, and renewing a licence once it is paid.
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

// ------------------------------------------------------------------ Cashfree
export const cashfreeReady = () => !!(process.env.CASHFREE_APP_ID && process.env.CASHFREE_SECRET_KEY);
const base = () => (process.env.CASHFREE_ENV === "production" ? "https://api.cashfree.com/pg" : "https://sandbox.cashfree.com/pg");

async function cf<R>(path: string, init: RequestInit = {}): Promise<R> {
  const r = await fetch(base() + path, {
    ...init,
    cache: "no-store",
    headers: {
      "content-type": "application/json",
      "x-client-id": process.env.CASHFREE_APP_ID || "",
      "x-client-secret": process.env.CASHFREE_SECRET_KEY || "",
      "x-api-version": process.env.CASHFREE_API_VERSION || "2025-01-01",
    },
  });
  const j = (await r.json().catch(() => ({}))) as Record<string, unknown>;
  if (!r.ok) throw new HttpError(502, "Cashfree said: " + String(j.message || j.error_description || r.status));
  return j as R;
}

/** Starts a payment for one frequency: saves a pending payment and returns Cashfree's hosted payment page. */
export async function createPaymentLink(t: Tenant, freq: Frequency, who: { name: string; email: string; phone: string }) {
  const price = priceFor(t, freq);
  if (!price || price <= 0) throw new HttpError(400, "That option isn't available for this company. Ask your provider.");
  const digits = who.phone.replace(/\D/g, "");
  if (digits.length < 10) throw new HttpError(400, "Enter a 10-digit mobile number.");
  const phone = digits.slice(-10);
  const email = who.email.trim();
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError(400, "That email address doesn't look right.");
  const linkId = "zl_" + crypto.randomBytes(8).toString("hex");
  const { months, label } = FREQUENCIES[freq];
  await db.insert(P).values({ licenceId: t.id, frequency: freq, months, amount: price.toFixed(2), currency: t.billingCurrency, method: "cashfree", status: "pending", linkId });
  const app = appUrl();
  const meta: Record<string, string> = { return_url: app + "/pay/" + t.publicId + "?link=" + linkId };
  if (app.startsWith("https://")) meta.notify_url = app + "/api/webhooks/cashfree";
  const body = {
    link_id: linkId,
    link_amount: Number(price.toFixed(2)),
    link_currency: t.billingCurrency,
    link_purpose: ("Zentra licence, " + t.name + ", " + label).slice(0, 500),
    customer_details: { customer_name: (who.name.trim() || t.name).slice(0, 100), customer_phone: phone, ...(email ? { customer_email: email } : {}) },
    link_meta: meta,
    link_notify: { send_sms: false, send_email: false },
  };
  try {
    const r = await cf<{ link_url?: string }>("/links", { method: "POST", body: JSON.stringify(body) });
    if (!r.link_url) throw new HttpError(502, "Cashfree didn't return a payment link.");
    await db.update(P).set({ linkUrl: r.link_url }).where(eq(P.linkId, linkId));
    return { url: r.link_url, linkId };
  } catch (e) {
    await db.delete(P).where(and(eq(P.linkId, linkId), eq(P.status, "pending")));
    throw e;
  }
}

/**
 * Asks Cashfree whether a link we made has been paid, and renews the licence if so. The webhook and the page the
 * customer returns to both call this, so we never trust a request's own claim that it was paid.
 */
export async function confirmLink(linkId: string) {
  const [p] = await db.select().from(P).where(eq(P.linkId, linkId));
  if (!p) return null;
  if (p.status === "paid") return p;
  const l = await cf<{ link_status?: string; link_amount_paid?: number | string }>("/links/" + encodeURIComponent(linkId));
  const paid = l.link_status === "PAID" || (Number(l.link_amount_paid ?? 0) > 0 && Number(l.link_amount_paid) >= Number(p.amount));
  return paid ? applyPayment(p.id) : p;
}

/** Cashfree signs the raw body: base64(HMAC-SHA256(secret, timestamp + body)). */
export function webhookValid(raw: string, timestamp: string | null, signature: string | null) {
  const secret = process.env.CASHFREE_SECRET_KEY;
  if (!secret || !timestamp || !signature) return false;
  const want = Buffer.from(crypto.createHmac("sha256", secret).update(timestamp + raw).digest("base64"));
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
  const from = daysLeft(t.validUntil) > -GRACE_DAYS ? t.validUntil : todayISO();
  const to = plusMonths(from, p0.months);
  const [p] = await db.update(P)
    .set({ status: "paid", paidAt: paidOn ? new Date(paidOn + "T12:00:00Z") : new Date(), periodFrom: from, periodTo: to })
    .where(and(eq(P.id, paymentId), ne(P.status, "paid")))
    .returning();
  if (!p) return p0;
  await db.update(T).set({ validUntil: to, billingFrequency: p.frequency }).where(eq(T.id, t.id));
  return p;
}

/** A payment received outside Cashfree (bank transfer, cash, UPI): recorded by a platform admin, and renews the licence. */
export async function recordManualPayment(t: Tenant, x: { frequency: Frequency; amount: number; method: string; reference?: string; note?: string; paidOn?: string; by: string }) {
  const [row] = await db.insert(P).values({
    licenceId: t.id, frequency: x.frequency, months: FREQUENCIES[x.frequency].months, amount: x.amount.toFixed(2), currency: t.billingCurrency,
    method: x.method, status: "pending", reference: x.reference?.trim() || null, note: x.note?.trim() || null, recordedBy: x.by,
  }).returning();
  return applyPayment(row.id, x.paidOn);
}
