"use client";
// The plan grid (day / week / month). Used by the Planner page and by the client share page.
import { useState } from "react";
import { Bell, BellRing, Check, FileText, Paperclip, Plus, StickyNote } from "lucide-react";
import { cx } from "@/components/ui";

export const KINDS: Record<string, { label: string; color: string }> = {
  post: { label: "Post", color: "#2563EB" }, reel: { label: "Reel", color: "#DB2777" }, story: { label: "Story", color: "#7C3AED" },
  meeting: { label: "Meeting", color: "#CA8A04" }, task: { label: "Task", color: "#0F766E" }, note: { label: "Note", color: "#64748B" },
};
export type PlanItem = { id: string; day: string; kind: string; title: string; notes: string | null; atTime: string | null; done: boolean; remindAt: string | null };
export type PlanDay = { day: string; managerBy: string | null; managerAt: string | null; clientBy: string | null; clientAt: string | null; note: string | null; remindAt: string | null };
export type PlanFile = { id: string; name: string; size: number; mime: string | null; day: string };
export type { Mode } from "@/lib/plandates";
import type { Mode } from "@/lib/plandates";

export { iso, addDays, weekStart, rangeOf, rangeLabel } from "@/lib/plandates";
import { rangeOf, iso } from "@/lib/plandates";

export type BoardProps = {
  mode: Mode; cursor: Date; items: PlanItem[]; days: PlanDay[]; files: PlanFile[];
  /** Absent on the client page: no adding or editing. */
  onAdd?: (day: string) => void;
  onOpenItem: (i: PlanItem) => void;
  onDay: (d: Date) => void;
  onFiles: (day: string) => void;
  onReminder?: (day: string) => void;
  onNote: (day: string) => void;
  onApprove?: (day: string, who: "manager" | "client", value: boolean) => void;
  canManager: boolean; canClient: boolean;
  onMove?: (itemId: string, day: string) => void;
};

function Approval({ label, by, at, can, onToggle }: { label: string; by: string | null; at: string | null; can: boolean; onToggle: () => void }) {
  const on = !!at;
  return (
    <button type="button" disabled={!can} onClick={onToggle} aria-pressed={on}
      title={on ? `Approved by ${by} · ${new Date(at!).toLocaleString("en-AU", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}` : can ? `Approve as ${label.toLowerCase()}` : `Waiting for ${label.toLowerCase()} approval`}
      className={cx("flex min-w-0 flex-1 items-center justify-center gap-1 rounded-lg border px-1.5 py-1 text-[11.5px] font-medium transition-colors",
        on ? "border-emerald-500/50 bg-emerald-500/12 text-emerald-800 dark:text-emerald-300" : "border-line bg-surface text-ink-2",
        can && !on && "hover:border-line-strong hover:text-ink", !can && "cursor-default")}>
      <Check size={12} className={on ? "" : "opacity-40"} /><span className="truncate">{label}</span>
    </button>
  );
}

function ItemChip({ i, onOpen, compact }: { i: PlanItem; onOpen: () => void; compact?: boolean }) {
  const k = KINDS[i.kind] ?? KINDS.note;
  return (
    <button type="button" draggable onDragStart={(e) => e.dataTransfer.setData("text/plan-item", i.id)} onClick={(e) => { e.stopPropagation(); onOpen(); }}
      className={cx("group/i w-full rounded-lg border border-line bg-surface text-left shadow-[0_1px_2px_rgb(0_0_0/0.04)] hover:border-line-strong", compact ? "px-1.5 py-0.5" : "px-2.5 py-2", i.done && "opacity-55")}
      style={{ borderLeft: `3px solid ${k.color}` }}>
      {compact ? <span className="block truncate text-[11.5px]">{i.title}</span> : (
        <>
          <span className="flex items-center gap-1.5 text-[11px] font-semibold" style={{ color: k.color }}>
            {k.label}{i.atTime && <span className="font-normal text-ink-3">{i.atTime}</span>}
            {i.remindAt && <BellRing size={11} className="ml-auto text-ink-3" aria-label="Has a reminder" />}
          </span>
          <span className={cx("mt-0.5 block text-[13px] font-medium leading-snug", i.done && "line-through")}>{i.title}</span>
          {i.notes && <span className="mt-0.5 line-clamp-2 block text-[12px] text-ink-2">{i.notes}</span>}
        </>
      )}
    </button>
  );
}

export function PlanBoard(p: BoardProps) {
  const r = rangeOf(p.mode, p.cursor);
  const today = iso(new Date());
  const [over, setOver] = useState<string | null>(null);
  const dayRow = (d: string) => p.days.find((x) => x.day === d);
  const itemsOn = (d: string) => p.items.filter((i) => i.day === d);
  const filesOn = (d: string) => p.files.filter((f) => f.day === d);

  if (p.mode === "month") {
    return (
      <div className="overflow-hidden rounded-2xl border border-line bg-surface">
        <div className="grid grid-cols-7 border-b border-line text-center text-xs font-medium text-ink-3">{["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => <div key={d} className="py-1.5">{d}</div>)}</div>
        <div className="grid grid-cols-7">
          {r.days.map((d) => {
            const k = iso(d), list = itemsOn(k), row = dayRow(k);
            return (
              <div key={k} onClick={() => p.onDay(d)} title="Open this day" className={cx("min-h-28 cursor-pointer border-b border-r border-line p-1.5 hover:bg-surface-2/60", d.getMonth() !== p.cursor.getMonth() && "bg-surface-2/50")}>
                <div className="mb-1 flex items-center gap-1">
                  {row?.managerAt && <span className="size-1.5 rounded-full bg-emerald-500" title="Manager approved" />}
                  {row?.clientAt && <span className="size-1.5 rounded-full bg-sky-500" title="Client approved" />}
                  <span className={cx("ml-auto rounded-full px-1.5 text-xs", k === today ? "bg-brand font-bold text-white" : "text-ink-2")}>{d.getDate()}</span>
                </div>
                <div className="flex flex-col gap-0.5">{list.slice(0, 3).map((i) => <ItemChip key={i.id} i={i} compact onOpen={() => p.onOpenItem(i)} />)}</div>
                {list.length > 3 && <span className="text-[11px] text-ink-3">+{list.length - 3} more</span>}
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div className="overflow-x-auto pb-1">
      <div className={cx("grid gap-2.5", p.mode === "week" ? "min-w-[1120px] grid-cols-7" : "grid-cols-1")}>
        {r.days.map((d) => {
          const k = iso(d), list = itemsOn(k), row = dayRow(k), nf = filesOn(k).length;
          return (
            <section key={k} aria-label={d.toLocaleDateString("en-AU", { weekday: "long", day: "numeric", month: "long" })}
              onDragOver={(e) => { if (p.onMove) { e.preventDefault(); setOver(k); } }} onDragLeave={() => setOver(null)}
              onDrop={(e) => { setOver(null); const id = e.dataTransfer.getData("text/plan-item"); if (id && p.onMove) p.onMove(id, k); }}
              className={cx("flex min-h-[520px] flex-col rounded-2xl border bg-surface-2/60 p-2", k === today ? "border-brand/50" : "border-line", over === k && "bg-brand-soft")}>
              <button type="button" onClick={() => p.onDay(d)} disabled={p.mode === "day"} className="flex items-baseline justify-between px-1.5 pb-2 pt-1 text-left enabled:hover:opacity-80">
                <span className="text-[13px] text-ink-2">{d.toLocaleDateString("en-AU", { weekday: "long" })}</span>
                <span className={cx("text-[22px] font-semibold leading-none", k === today && "text-brand")}>{d.getDate()}</span>
              </button>
              <div className="flex flex-1 flex-col gap-1.5">
                {list.map((i) => <ItemChip key={i.id} i={i} onOpen={() => p.onOpenItem(i)} />)}
                {p.mode === "day" && row?.note && <p className="rounded-lg bg-amber-50 px-3 py-2 text-[13px] text-amber-950 dark:bg-amber-400/10 dark:text-amber-100"><StickyNote size={13} className="mr-1 inline" />{row.note}</p>}
                {p.mode === "day" && filesOn(k).length > 0 && (
                  <ul className="flex flex-col gap-1">{filesOn(k).map((f) => <li key={f.id} className="flex items-center gap-1.5 text-[13px]"><FileText size={13} className="text-ink-3" />{f.name}</li>)}</ul>
                )}
                {!list.length && !p.onAdd && <p className="px-1.5 text-[12.5px] text-ink-3">Nothing planned</p>}
              </div>
              {p.onAdd && (
                <button type="button" onClick={() => p.onAdd!(k)} className="mt-2 rounded-lg border border-dashed border-line-strong py-2 text-[13px] text-ink-2 hover:border-brand hover:text-brand">
                  <Plus size={13} className="mr-0.5 inline" />Add
                </button>
              )}
              <div className="mt-2 grid grid-cols-3 gap-1">
                <button type="button" onClick={() => p.onFiles(k)} aria-label={`Files for ${k}`} title={nf ? `${nf} file${nf === 1 ? "" : "s"}` : p.onAdd ? "Attach files" : "Files"}
                  className={cx("flex items-center justify-center gap-0.5 rounded-lg border border-line bg-surface py-1.5 text-[11.5px] hover:border-line-strong", nf ? "text-brand" : "text-ink-3")}>
                  <Paperclip size={13} />{nf || ""}
                </button>
                <button type="button" onClick={() => p.onReminder?.(k)} disabled={!p.onReminder} aria-label={`Reminder for ${k}`}
                  title={row?.remindAt ? `Reminder ${new Date(row.remindAt).toLocaleString("en-AU", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}` : "Set a reminder for this day"}
                  className={cx("flex items-center justify-center rounded-lg border border-line bg-surface py-1.5 enabled:hover:border-line-strong", row?.remindAt ? "text-brand" : "text-ink-3")}>
                  {row?.remindAt ? <BellRing size={13} /> : <Bell size={13} />}
                </button>
                <button type="button" onClick={() => p.onNote(k)} aria-label={`Note for ${k}`} title={row?.note ? row.note : p.onAdd ? "Add a note for this day" : "Day note"}
                  className={cx("flex items-center justify-center rounded-lg border border-line bg-surface py-1.5 hover:border-line-strong", row?.note ? "text-amber-600" : "text-ink-3")}>
                  <StickyNote size={13} />
                </button>
              </div>
              <div className={cx("mt-1.5 flex gap-1", p.mode === "week" && "flex-col")}>
                <Approval label="Manager" by={row?.managerBy ?? null} at={row?.managerAt ?? null} can={p.canManager} onToggle={() => p.onApprove?.(k, "manager", !row?.managerAt)} />
                <Approval label="Client" by={row?.clientBy ?? null} at={row?.clientAt ?? null} can={p.canClient} onToggle={() => p.onApprove?.(k, "client", !row?.clientAt)} />
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}

export function Legend() {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-ink-2">
      {Object.values(KINDS).map((k) => <span key={k.label} className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-sm" style={{ background: k.color }} />{k.label}</span>)}
      <span className="inline-flex items-center gap-1.5"><BellRing size={13} />Has a reminder</span>
      <span className="inline-flex items-center gap-1.5"><Check size={13} className="text-emerald-600" />Approved</span>
    </div>
  );
}
