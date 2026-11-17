export function fmtDate(d?: string | Date | null, tz = "Australia/Melbourne", locale = "en-AU") {
  if (!d) return "";
  return new Intl.DateTimeFormat(locale, { day: "2-digit", month: "2-digit", year: "numeric", timeZone: tz }).format(new Date(d));
}
export function fmtDateTime(d?: string | Date | null, tz = "Australia/Melbourne", locale = "en-AU") {
  if (!d) return "";
  return new Intl.DateTimeFormat(locale, {
    day: "2-digit", month: "short", hour: "numeric", minute: "2-digit", timeZone: tz,
  }).format(new Date(d));
}
export function relTime(d?: string | Date | null) {
  if (!d) return "";
  const diff = (new Date(d).getTime() - Date.now()) / 1000;
  const abs = Math.abs(diff);
  const rtf = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
  if (abs < 60) return "just now";
  if (abs < 3600) return rtf.format(Math.round(diff / 60), "minute");
  if (abs < 86400) return rtf.format(Math.round(diff / 3600), "hour");
  if (abs < 86400 * 30) return rtf.format(Math.round(diff / 86400), "day");
  return rtf.format(Math.round(diff / (86400 * 30)), "month");
}
export function initials(name?: string | null) {
  if (!name) return "?";
  const p = name.trim().split(/\s+/);
  return ((p[0]?.[0] ?? "") + (p.length > 1 ? p[p.length - 1][0] : "")).toUpperCase() || "?";
}
/** yyyy-mm-dd for <input type=date> */
export function toDateInput(d?: string | Date | null) {
  if (!d) return "";
  const x = new Date(d);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}`;
}
/** yyyy-mm-dd of a moment in the business time zone */
export function dayKey(d: string | Date, tz = "Australia/Melbourne") {
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(d));
}
export function isOverdue(d?: string | Date | null, tz?: string) {
  if (!d) return false;
  return dayKey(d, tz) < dayKey(new Date(), tz);
}
export function isToday(d?: string | Date | null, tz?: string) {
  if (!d) return false;
  return dayKey(d, tz) === dayKey(new Date(), tz);
}
