// Licence billing: what each company pays, Razorpay payment links, and renewing a licence once it is paid.
// Everything here runs inside asSystem (platform context). Payments are platform data, never company data.
import crypto from "node:crypto";
import { and, eq, inArray, isNull, like, lt, ne, or } from "drizzle-orm";
import { db, schema } from "@/db";
import { GRACE_DAYS, WARN_DAYS, daysLeft, todayISO } from "./licence";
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
export const ownPayUrl = (t: { publicId: string }) => appUrl() + "/pay/" + t.publicId;
/**
 * Where "Pay now" goes: Holistic Console's payment page (Stripe or Razorpay; Cashfree or Razorpay for rupees), signed with the
 * shared CONSOLE_SECRET. Until the console is connected, Zentra's own page.
 */
export function payUrl(t: { id: number; publicId: string }) {
  const secret = process.env.CONSOLE_SECRET || "";
  if (secret.length < 32) return ownPayUrl(t);
  const base = (process.env.CONSOLE_URL || "https://console.holisticgroup.com.au").replace(/\/+$/, "");
  return base + "/pay/zentra/" + t.id + "?s=" + crypto.createHmac("sha256", secret).update("pay.zentra|" + t.id).digest("hex").slice(0, 32);
}

/**
 * Months added to a date. A month-end stays a month-end (30 Nov + 1 month = 31 Dec, 31 Jan + 1 = 28 Feb,
 * 28 Feb + 1 = 31 Mar); any other day is kept where it can.
 */
export function plusMonths(iso: string, months: number) {
  const d = new Date(iso + "T00:00:00Z");
  const monthEnd = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate() === d.getUTCDate();
  const day = monthEnd ? 31 : d.getUTCDate();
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
  // A one-time-only payment (months = 0) doesn't move the valid-until date; a custom one moves it to the date picked.
  const from = daysLeft(t.validUntil) > -GRACE_DAYS ? t.validUntil : todayISO();
  const custom = p0.frequency === "custom" && p0.customUntil;
  const to = custom ? p0.customUntil! : p0.months > 0 ? plusMonths(from, p0.months) : t.validUntil;
  const moves = !!custom || p0.months > 0;
  const [p] = await db.update(P)
    .set({ status: "paid", paidAt: paidOn ? new Date(paidOn + "T12:00:00Z") : new Date(), periodFrom: from, periodTo: to })
    .where(and(eq(P.id, paymentId), ne(P.status, "paid")))
    .returning();
  if (!p) return p0;
  await db.update(T).set({
    ...(moves ? { validUntil: to } : {}), ...(p0.months > 0 && !custom ? { billingFrequency: p.frequency } : {}),
    ...(Number(p.oneTimeAmount) > 0 ? { oneTimePaid: true } : {}),
  }).where(eq(T.id, t.id));
  // Paid: close the "make the Zentra payment" to-dos and copy the payment into Nexora. Neither may undo the renewal.
  await closePaymentTodos(t.id).catch((e) => console.error("[billing] closing payment to-dos", e));
  void sendToNexora(p.id).catch((e) => console.error("[billing] Nexora", e));
  return p;
}

/** A payment received outside Razorpay (bank transfer, cash, UPI): recorded by a platform admin, and renews the licence. */
export async function recordManualPayment(t: Tenant, x: { frequency: Frequency | "custom"; customUntil?: string; amount: number; method: string; reference?: string; note?: string; paidOn?: string; by: string; includesOneTime?: boolean }) {
  const oneTime = x.includesOneTime ? oneTimeDue(t) : 0;
  const custom = x.frequency === "custom";
  if (custom && !(x.customUntil && /^\d{4}-\d{2}-\d{2}$/.test(x.customUntil))) throw new HttpError(400, "Pick the date the licence is paid until.");
  if (custom && x.customUntil! <= todayISO()) throw new HttpError(400, "The paid-until date must be after today.");
  const [row] = await db.insert(P).values({
    licenceId: t.id, frequency: x.frequency, months: custom ? 0 : FREQUENCIES[x.frequency as Frequency].months, customUntil: custom ? x.customUntil! : null, amount: x.amount.toFixed(2), oneTimeAmount: oneTime.toFixed(2), currency: t.billingCurrency,
    method: x.method, status: "pending", reference: x.reference?.trim() || null, note: x.note?.trim() || null, recordedBy: x.by,
  }).returning();
  return applyPayment(row.id, x.paidOn);
}

// ------------------------------------------------------------------ the to-do to pay
/**
 * Five days before the valid-until date (the payment due date), every admin of the company gets a to-do
 * "Make the Zentra payment", due on that date. Made once per due date, and closed when the payment comes in.
 * Run from the background jobs.
 */
export async function paymentTodos() {
  const { withTenant } = await import("@/db");
  const due = await db.select().from(T).where(eq(T.status, "active"));
  for (const t of due) {
    const left = daysLeft(t.validUntil);
    if (left > WARN_DAYS || left <= -GRACE_DAYS) continue;
    try {
      await withTenant(t.id, async () => {
        const M = schema.teamMembers, D = schema.todos;
        const admins = await db.select({ id: M.id }).from(M).where(and(eq(M.active, true), inArray(M.role, ["owner", "admin"])));
        for (const a of admins) {
          await db.insert(D).values({
            title: "Make the Zentra payment (due " + t.validUntil + ")", memberId: a.id, dueDate: t.validUntil, critical: true,
            remarks: "Pay online here: " + payUrl(t) + "\nOnce it is paid, Zentra closes this to-do and moves your licence end date forward.",
            autoKey: "zentra-pay:" + t.validUntil + ":" + a.id,
          }).onConflictDoNothing();
        }
      }, { publicId: t.publicId, name: t.name });
    } catch (e) { console.error("[billing] payment to-do for company " + t.id, e); }
  }
}

/** The licence was paid: the open "make the Zentra payment" to-dos are done. */
async function closePaymentTodos(tenantId: number) {
  const { withTenant } = await import("@/db");
  const [t] = await db.select({ publicId: T.publicId, name: T.name }).from(T).where(eq(T.id, tenantId));
  if (!t) return;
  await withTenant(tenantId, async () => {
    const D = schema.todos;
    await db.update(D).set({ status: "done", doneAt: new Date() }).where(and(eq(D.status, "open"), like(D.autoKey, "zentra-pay:%")));
  }, t);
}

// ------------------------------------------------------------------ Nexora
/**
 * Every paid licence payment (Razorpay, or recorded by a platform admin) is copied to Nexora as a payment received.
 * Set NEXORA_URL (e.g. https://nexora.holisticgroup.com.au) and NEXORA_LINK_KEY (nxz_..., from Nexora →
 * Configuration → Zentra link). Without them nothing is sent. A failed send is retried by the background jobs.
 */
export const nexoraReady = () => !!(process.env.NEXORA_URL && /^nxz_\d+_[0-9a-f]{48}$/.test(process.env.NEXORA_LINK_KEY || ""));
const MAX_TRIES = 10;

export async function sendToNexora(paymentId: string) {
  if (!nexoraReady()) return;
  const [p] = await db.select().from(P).where(eq(P.id, paymentId));
  if (!p || p.status !== "paid" || p.nexoraStatus === "sent" || p.nexoraStatus === "skipped" || Number(p.amount) <= 0) return;
  const [t] = await db.select().from(T).where(eq(T.id, p.licenceId));
  if (!t) return;
  const [, tenant, key] = (process.env.NEXORA_LINK_KEY || "").match(/^nxz_(\d+)_([0-9a-f]{48})$/)!;
  const what = p.frequency === "one_time" ? "one-time cost" : p.frequency === "custom" ? "custom period" : FREQUENCIES[p.frequency as Frequency]?.label ?? p.frequency;
  const payload = JSON.stringify({
    id: p.id, customer: t.name, date: (p.paidAt ?? new Date()).toISOString().slice(0, 10), currency: p.currency, amount: Number(p.amount),
    method: p.method, reference: p.reference || p.linkId || "",
    remarks: "Zentra licence, " + t.name + ", " + what + (p.periodFrom && p.periodTo ? " (" + p.periodFrom + " to " + p.periodTo + ")" : "") + (Number(p.oneTimeAmount) > 0 ? ", incl. one-time cost " + p.oneTimeAmount : ""),
  });
  const ts = Math.floor(Date.now() / 1000);
  const sig = "t=" + ts + ",v1=" + crypto.createHmac("sha256", key).update(ts + "." + payload, "utf8").digest("hex");
  try {
    const r = await fetch(process.env.NEXORA_URL!.replace(/\/$/, "") + "/api/integrations/zentra/payment", {
      method: "POST", cache: "no-store", signal: AbortSignal.timeout(20_000),
      headers: { "content-type": "application/json", "x-link-tenant": tenant, "x-link-sig": sig },
      body: JSON.stringify({ payload }),
    });
    const j = (await r.json().catch(() => ({}))) as { number?: string; message?: string | string[] };
    if (!r.ok) throw new Error("Nexora said: " + (Array.isArray(j.message) ? j.message.join(", ") : j.message || r.status));
    await db.update(P).set({ nexoraStatus: "sent", nexoraRef: j.number || null, nexoraError: null, nexoraTries: p.nexoraTries + 1 }).where(eq(P.id, p.id));
  } catch (e) {
    await db.update(P).set({ nexoraStatus: "failed", nexoraError: String((e as Error).message).slice(0, 300), nexoraTries: p.nexoraTries + 1 }).where(eq(P.id, p.id));
  }
}

/** Retries payments that didn't reach Nexora (up to 10 tries). Run from the background jobs. */
export async function retryNexora() {
  if (!nexoraReady()) return;
  const left = await db.select({ id: P.id }).from(P)
    .where(and(eq(P.status, "paid"), or(isNull(P.nexoraStatus), eq(P.nexoraStatus, "failed")), lt(P.nexoraTries, MAX_TRIES))).limit(20);
  for (const x of left) await sendToNexora(x.id);
}
