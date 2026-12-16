// Dates and labels in plain words, in the phone's own time zone and language.
const DAY = 86_400_000;
export const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const today = () => ymd(new Date());
/** A time straight from the database, such as 2026-12-15 12:33:21.123456+00, which phones can't read as it is. */
export const dbTime = (s: string) => new Date(s.replace(' ', 'T').replace(/(\.\d{3})\d+/, '$1').replace(/([+-]\d\d)$/, '$1:00'));
export const addDays = (d: Date, n: number) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const atNoon = (s: string) => new Date(s + 'T12:00:00');

/** "Today", "Tomorrow", "Yesterday", "Mon 8 Dec", "8 Dec 2027". */
export function dayLabel(s: string | Date) {
  const d = typeof s === 'string' ? (s.length === 10 ? atNoon(s) : new Date(s)) : s;
  const diff = Math.round((atNoon(ymd(d)).getTime() - atNoon(today()).getTime()) / DAY);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Tomorrow';
  if (diff === -1) return 'Yesterday';
  const sameYear = d.getFullYear() === new Date().getFullYear();
  if (Math.abs(diff) < 7) return d.toLocaleDateString(undefined, { weekday: 'long' });
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', ...(sameYear ? { weekday: 'short' } : { year: 'numeric' }) });
}
export const time = (s: string | Date) => new Date(s).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
export const dayTime = (s: string) => `${dayLabel(s)}, ${time(s)}`;

/** "just now", "5 min ago", "3 h ago", "2 days ago", or a date. */
export function ago(s: string) {
  const m = Math.round((Date.now() - new Date(s).getTime()) / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  if (d < 7) return `${d} day${d === 1 ? '' : 's'} ago`;
  return dayLabel(s);
}

/** Due state of a YYYY-MM-DD date (tasks). */
export function due(s: string | null) {
  if (!s) return null;
  const t = today();
  return { label: dayLabel(s), late: s < t, isToday: s === t };
}
/** When a follow-up (a date-time) is due. */
export function followUp(s: string | null) {
  if (!s) return null;
  const d = new Date(s); const late = d.getTime() < Date.now(); const isToday = ymd(d) === today();
  return { label: dayTime(s), late: late && !isToday ? true : late, isToday };
}

export const initials = (name: string) => name.trim().split(/\s+/).slice(0, 2).map((p) => p[0]?.toUpperCase() ?? '').join('') || '?';
export function duration(sec: number) {
  if (!sec) return '0m';
  const h = Math.floor(sec / 3600), m = Math.round((sec % 3600) / 60);
  return h ? `${h}h ${m}m` : `${m}m`;
}
export const greeting = () => { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'; };

/** Phone digits for links (keeps a leading +). */
export const dialable = (p: string) => p.replace(/[^\d+]/g, '');
/** WhatsApp wants the full international number without +. A local number (starting 0, or a bare 10-digit
 *  Indian mobile) gets the company's country code. */
const CC: Record<string, string> = { Australia: '61', India: '91', 'New Zealand': '64', 'United Kingdom': '44', 'United States': '1', Canada: '1', Singapore: '65', 'United Arab Emirates': '971' };
export const whatsapp = (p: string, country?: string | null) => {
  let d = p.replace(/\D/g, '');
  if (p.trim().startsWith('+')) return d;
  const cc = CC[country ?? ''] ?? '';
  if (d.startsWith('0')) return cc + d.slice(1);
  if (cc === '91' && d.length === 10) return cc + d;
  return d;
};
