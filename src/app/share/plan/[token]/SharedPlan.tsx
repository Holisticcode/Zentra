"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight, Download, FileText } from "lucide-react";
import { Legend, PlanBoard, addDays, iso, rangeLabel, type Mode, type PlanDay, type PlanFile, type PlanItem } from "@/app/(app)/planner/PlanBoard";
import { KINDS } from "@/app/(app)/planner/PlanBoard";
import { ZentraLogo } from "@/components/ZentraMark";

type Props = {
  token: string; mode: Mode; date: string;
  share: { name: string; canApprove: boolean };
  company: { c: string; logo: string | null; name: string } | undefined;
  plan: { project: { name: string; status: string; clientName: string | null }; items: PlanItem[]; days: PlanDay[]; files: PlanFile[] };
};

export function SharedPlan({ token, mode, date, share, company, plan }: Props) {
  const router = useRouter();
  const cursor = new Date(date + "T09:00:00");
  const [days, setDays] = useState(plan.days);
  const [open, setOpen] = useState<{ kind: "item"; i: PlanItem } | { kind: "files" | "note"; day: string } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const go = (m: Mode, d: Date) => router.push(`/share/plan/${token}?mode=${m}&date=${iso(d)}`);
  const move = (n: number) => go(mode, mode === "day" ? addDays(cursor, n) : mode === "week" ? addDays(cursor, 7 * n) : new Date(cursor.getFullYear(), cursor.getMonth() + n, 1));
  const approve = async (day: string, _who: "manager" | "client", value: boolean) => {
    setErr(null);
    const res = await fetch(`/api/share/plan/${token}/approve`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ day, approved: value }) });
    if (!res.ok) { setErr((await res.json()).error ?? "Couldn't save that."); return; }
    setDays((ds) => { const at = value ? new Date().toISOString() : null; const by = value ? share.name : null; const cur = ds.find((d) => d.day === day);
      return cur ? ds.map((d) => (d.day === day ? { ...d, clientAt: at, clientBy: by } : d)) : [...ds, { day, managerAt: null, managerBy: null, note: null, remindAt: null, clientAt: at, clientBy: by }]; });
  };
  return (
    <div className="min-h-dvh bg-canvas" style={company?.c ? ({ ["--brand" as string]: company.c }) : undefined}>
      <header className="flex flex-wrap items-center gap-3 border-b border-line bg-surface px-5 py-3">
        {company?.logo ? <img src={company.logo} alt="" className="h-9 w-auto" /> : null}
        <div className="min-w-0">
          <p className="text-[18px] font-semibold">{plan.project.name}</p>
          <p className="text-[13px] text-ink-2">{company?.name} · shared with {share.name}</p>
        </div>
        <span className="ml-auto text-[12px] text-ink-3"><ZentraLogo size={22} /></span>
      </header>
      <main className="mx-auto flex max-w-[1500px] flex-col gap-3 px-4 py-5">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-xl border border-line bg-surface p-0.5">
            {(["day", "week", "month"] as const).map((m) => <button key={m} onClick={() => go(m, cursor)} aria-pressed={mode === m} className={`rounded-lg px-3.5 py-1.5 text-[14px] capitalize ${mode === m ? "bg-surface-2 font-semibold" : "text-ink-2"}`}>{m}</button>)}
          </div>
          <div className="flex items-center rounded-xl border border-line bg-surface p-0.5 text-[14px]">
            <button onClick={() => move(-1)} className="flex items-center gap-1 rounded-lg px-2.5 py-1.5 hover:bg-surface-2" aria-label="Previous"><ChevronLeft size={15} /></button>
            <button onClick={() => go(mode, new Date())} className="rounded-lg px-2.5 py-1.5 hover:bg-surface-2">Today</button>
            <button onClick={() => move(1)} className="flex items-center gap-1 rounded-lg px-2.5 py-1.5 hover:bg-surface-2" aria-label="Next"><ChevronRight size={15} /></button>
          </div>
          <span className="text-[16px] font-semibold">{rangeLabel(mode, cursor)}</span>
          <span className="ml-auto text-[13px] text-ink-2">{share.canApprove ? "Tick Client under a day to approve it." : "View only."}</span>
        </div>
        {err && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{err}</p>}
        <PlanBoard mode={mode} cursor={cursor} items={plan.items} days={days} files={plan.files}
          onOpenItem={(i) => setOpen({ kind: "item", i })} onDay={(d) => go("day", d)} onFiles={(day) => setOpen({ kind: "files", day })} onNote={(day) => setOpen({ kind: "note", day })}
          onApprove={approve} canManager={false} canClient={share.canApprove} />
        <Legend />
      </main>
      {open && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4" onClick={() => setOpen(null)}>
          <div className="w-full max-w-md rounded-2xl bg-surface p-5 shadow-pop" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
            {open.kind === "item" ? (
              <>
                <p className="text-[12px] font-semibold" style={{ color: KINDS[open.i.kind]?.color }}>{KINDS[open.i.kind]?.label} · {new Date(open.i.day + "T00:00:00").toLocaleDateString("en-AU", { weekday: "short", day: "numeric", month: "short" })}{open.i.atTime ? ` · ${open.i.atTime}` : ""}</p>
                <p className="mt-1 text-[17px] font-semibold">{open.i.title}</p>
                {open.i.notes && <p className="mt-2 whitespace-pre-wrap text-sm text-ink-2">{open.i.notes}</p>}
              </>
            ) : open.kind === "note" ? (
              <p className="whitespace-pre-wrap text-sm">{days.find((d) => d.day === open.day)?.note ?? "No note for this day."}</p>
            ) : (
              <ul className="flex flex-col gap-1.5">
                {plan.files.filter((f) => f.day === open.day).map((f) => (
                  <li key={f.id} className="flex items-center gap-2 text-sm"><FileText size={14} className="text-ink-3" />
                    <a href={`/api/share/plan/${token}/files/${f.id}?view=1`} target="_blank" rel="noopener noreferrer" className="min-w-0 flex-1 truncate hover:underline">{f.name}</a>
                    <a href={`/api/share/plan/${token}/files/${f.id}`} aria-label={`Download ${f.name}`}><Download size={14} /></a></li>
                ))}
                {!plan.files.some((f) => f.day === open.day) && <li className="text-sm text-ink-3">No files for this day.</li>}
              </ul>
            )}
            <button onClick={() => setOpen(null)} className="mt-4 rounded-lg border border-line px-3 py-1.5 text-sm">Close</button>
          </div>
        </div>
      )}
    </div>
  );
}
