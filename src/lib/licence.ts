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

export type LicenceStatus = "active" | "expiring" | "expired" | "suspended";

type LicenceLike = { status: string; validUntil: string; pausedFrom: string | null; pausedUntil: string | null };

/** Paused today: suspended outright, or inside a pause window (from <= today < until). */
export function isPaused(t: LicenceLike, today = todayISO()) {
  if (t.status === "suspended") return true;
  return !!t.pausedFrom && t.pausedFrom <= today && (!t.pausedUntil || today < t.pausedUntil);
}

export function licenceState(t: LicenceLike) {
  const left = daysLeft(t.validUntil);
  const status: LicenceStatus = isPaused(t) ? "suspended" : left < 0 ? "expired" : left <= 30 ? "expiring" : "active";
  const today = todayISO();
  const pauseScheduled = !!t.pausedFrom && t.pausedFrom > today;
  return { status, daysLeft: left, blocked: status === "suspended" || status === "expired", pauseScheduled };
}

export function addMonths(iso: string, months: number) {
  const d = new Date(iso + "T00:00:00Z");
  d.setUTCMonth(d.getUTCMonth() + months);
  return d.toISOString().slice(0, 10);
}
