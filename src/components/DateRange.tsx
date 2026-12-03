"use client";
// From / To date filter with quick ranges. Dates are YYYY-MM-DD in the browser's time zone.
import { X } from "lucide-react";
import { Input, Label, Select } from "@/components/ui";

const ymd = (d: Date) => d.toLocaleDateString("en-CA");
const add = (d: Date, n: number) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };

function preset(k: string): [string, string] {
  const t = new Date(); t.setHours(12, 0, 0, 0);
  const mon = add(t, -((t.getDay() + 6) % 7));
  switch (k) {
    case "today": return [ymd(t), ymd(t)];
    case "week": return [ymd(mon), ymd(add(mon, 6))];
    case "next7": return [ymd(t), ymd(add(t, 6))];
    case "month": return [ymd(new Date(t.getFullYear(), t.getMonth(), 1)), ymd(new Date(t.getFullYear(), t.getMonth() + 1, 0))];
    case "lastmonth": return [ymd(new Date(t.getFullYear(), t.getMonth() - 1, 1)), ymd(new Date(t.getFullYear(), t.getMonth(), 0))];
    case "last30": return [ymd(add(t, -29)), ymd(t)];
    default: return ["", ""];
  }
}
const PRESETS: [string, string][] = [["today", "Today"], ["week", "This week"], ["next7", "Next 7 days"], ["month", "This month"], ["lastmonth", "Last month"], ["last30", "Last 30 days"]];

export function DateRange({ from, to, onChange, label = "Dates" }: { from: string; to: string; onChange: (from: string, to: string) => void; label?: string }) {
  const active = PRESETS.find(([k]) => { const [f, t] = preset(k); return f === from && t === to; })?.[0] ?? (from || to ? "custom" : "");
  return (
    <div>
      <Label>{label}</Label>
      <div className="flex h-10 items-center gap-1.5">
        <Select aria-label="Quick date range" value={active} onChange={(e) => { const v = e.target.value; if (v !== "custom") onChange(...preset(v)); }} className="h-10 !w-36">
          <option value="">Any date</option>
          {PRESETS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          {active === "custom" && <option value="custom">Custom</option>}
        </Select>
        <Input type="date" aria-label="From date" value={from} max={to || undefined} onChange={(e) => onChange(e.target.value, to)} className="h-10 !w-[9.5rem]" />
        <span className="text-sm text-ink-3">to</span>
        <Input type="date" aria-label="To date" value={to} min={from || undefined} onChange={(e) => onChange(from, e.target.value)} className="h-10 !w-[9.5rem]" />
        {(from || to) && (
          <button type="button" onClick={() => onChange("", "")} aria-label="Clear dates" title="Clear dates" className="grid size-8 place-items-center rounded-lg text-ink-3 hover:bg-surface-2 hover:text-ink"><X size={15} /></button>
        )}
      </div>
    </div>
  );
}
