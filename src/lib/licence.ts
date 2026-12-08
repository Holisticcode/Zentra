// Licence validity. A licence is valid through the end of its "valid until" day (business time zone).

export function todayISO() {
  const tz = process.env.APP_TIMEZONE || "Australia/Melbourne";
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}

export function daysLeft(validUntil: string) {
  const a = Date.parse(todayISO() + "T00:00:00Z");
  const b = Date.parse(validUntil + "T00:00:00Z");
  return Math.round((b - a) / 86400000);
}

/** The yellow "payment due" banner starts this many days before the due date (the valid-until date). */
export const WARN_DAYS = 5;
/** After the due date the workspace keeps working, with a red banner, for this many days. Then it stops until the payment is made. */
export const GRACE_DAYS = 5;
/** Payment banners and the grace period only apply when BILLING_ENFORCE=1 is set in the server env. Off by default: behaviour is then exactly as before (no banners, stops the day after valid-until). */
export const BILLING_ENFORCE = process.env.BILLING_ENFORCE === "1";

/** ok = nothing to show; due = yellow banner; overdue = red banner (still working); blocked = stopped. */
export type PaymentState = "ok" | "due" | "overdue" | "blocked";
export function paymentState(left: number): PaymentState {
  if (!BILLING_ENFORCE) return "ok";
return left <= -GRACE_DAYS ? "blocked" : left < 0 ? "overdue" : left <= WARN_DAYS ? "due" : "ok";
}

export type LicenceStatus = "active" | "expiring" | "expired" | "suspended";

type LicenceLike = { status: string; validUntil: string; pausedFrom: string | null; pausedUntil: string | null };

/** Paused today: suspended outright, or inside a pause window (from <= today < until). */
export function isPaused(t: LicenceLike, today = todayISO()) {
  if (t.status === "suspended") return true;
  return !!t.pausedFrom && t.pausedFrom <= today && (!t.pausedUntil || today < t.pausedUntil);
}

export function licenceState(t: LicenceLike) {
  const left = daysLeft(t.validUntil);
  const status: LicenceStatus = isPaused(t) ? "suspended" : left <= (BILLING_ENFORCE ? -GRACE_DAYS : -1) ? "expired" : left <= 30 ? "expiring" : "active";
  const today = todayISO();
  const pauseScheduled = !!t.pausedFrom && t.pausedFrom > today;
  return { status, daysLeft: left, blocked: status === "suspended" || status === "expired", pauseScheduled, payment: paymentState(left), graceLeft: Math.max(0, GRACE_DAYS + left) };
}

export function addMonths(iso: string, months: number) {
  const d = new Date(iso + "T00:00:00Z");
  d.setUTCMonth(d.getUTCMonth() + months);
  return d.toISOString().slice(0, 10);
}
