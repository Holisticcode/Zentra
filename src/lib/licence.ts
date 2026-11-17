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

export function licenceState(t: { status: string; validUntil: string }) {
  const left = daysLeft(t.validUntil);
  const status: LicenceStatus = t.status === "suspended" ? "suspended" : left < 0 ? "expired" : left <= 30 ? "expiring" : "active";
  return { status, daysLeft: left, blocked: status === "suspended" || status === "expired" };
}

export function addMonths(iso: string, months: number) {
  const d = new Date(iso + "T00:00:00Z");
  d.setUTCMonth(d.getUTCMonth() + months);
  return d.toISOString().slice(0, 10);
}
