// Date ranges for the planner (day / week / month). Shared by server and browser.
export type Mode = "day" | "week" | "month";

export const iso = (d: Date) => d.toLocaleDateString("en-CA");
export const addDays = (d: Date, n: number) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
export const weekStart = (d: Date) => addDays(new Date(d.getFullYear(), d.getMonth(), d.getDate()), -((d.getDay() + 6) % 7));
export function rangeOf(mode: Mode, cursor: Date) {
  if (mode === "day") return { from: iso(cursor), to: iso(cursor), days: [new Date(cursor)] };
  if (mode === "week") { const s = weekStart(cursor); return { from: iso(s), to: iso(addDays(s, 6)), days: Array.from({ length: 7 }, (_, i) => addDays(s, i)) }; }
  const s = weekStart(new Date(cursor.getFullYear(), cursor.getMonth(), 1));
  return { from: iso(s), to: iso(addDays(s, 41)), days: Array.from({ length: 42 }, (_, i) => addDays(s, i)) };
}
export function rangeLabel(mode: Mode, cursor: Date) {
  const r = rangeOf(mode, cursor);
  if (mode === "day") return cursor.toLocaleDateString("en-AU", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  if (mode === "month") return cursor.toLocaleDateString("en-AU", { month: "long", year: "numeric" });
  const a = new Date(r.from + "T00:00:00"), b = new Date(r.to + "T00:00:00");
  return a.getMonth() === b.getMonth()
    ? `${a.getDate()}–${b.getDate()} ${b.toLocaleDateString("en-AU", { month: "short", year: "numeric" })}`
    : `${a.toLocaleDateString("en-AU", { day: "numeric", month: "short" })} – ${b.toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" })}`;
}

