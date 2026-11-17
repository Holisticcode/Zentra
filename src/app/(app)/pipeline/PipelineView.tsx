"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { CalendarClock, PhoneCall, Search } from "lucide-react";
import { Avatar, Button, Modal, SourceMark, api, cx, notifyChanged, useOnChanged, useToast } from "@/components/ui";
import { useContactPanel, useFmt, useWorkspace } from "@/components/workspace";
import { CLOSED_STAGES, STAGES } from "@/lib/constants";

type Card = {
  id: string; fullName: string; phone: string | null; stage: string; nextFollowUp: string | null; callAttempts: number;
  source: string; course: string | null; outcomeReason: string | null; createdAt: string; owner: { name: string; color: string } | null;
};

export function PipelineView() {
  const [items, setItems] = useState<Card[] | null>(null);
  const [q, setQ] = useState("");
  const [owner, setOwner] = useState("");
  const [source, setSource] = useState("");
  const [dragId, setDragId] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [pending, setPending] = useState<{ card: Card; stage: string } | null>(null);
  const { team } = useWorkspace();
  const toast = useToast();
  const panel = useContactPanel();
  const fmt = useFmt();

  const load = useCallback(() => {
    const p = new URLSearchParams();
    if (q.trim()) p.set("q", q.trim());
    if (owner) p.set("owner", owner);
    if (source) p.set("source", source);
    api<Card[]>(`/api/pipeline?${p}`).then(setItems).catch((e) => toast(e.message, "error"));
  }, [q, owner, source, toast]);
  useEffect(() => { const t = setTimeout(load, q ? 200 : 0); return () => clearTimeout(t); }, [load, q]);
  useOnChanged(load);

  const columns = useMemo(() => STAGES.map((s) => ({ ...s, cards: (items ?? []).filter((c) => c.stage === s.key) })), [items]);

  const move = async (card: Card, stage: string) => {
    setItems((xs) => xs?.map((x) => (x.id === card.id ? { ...x, stage } : x)) ?? null);
    try {
      await api(`/api/contacts/${card.id}`, { method: "PATCH", json: { stage } });
      toast(`${card.fullName} moved to ${stage}`);
      notifyChanged();
    } catch (e) {
      toast((e as Error).message, "error");
      load();
    }
  };

  const drop = (stage: string) => {
    const card = items?.find((c) => c.id === dragId);
    setDragId(null); setOver(null);
    if (!card || card.stage === stage) return;
    if (CLOSED_STAGES.includes(stage)) setPending({ card, stage });
    else move(card, stage);
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[26px] font-semibold tracking-tight">Pipeline</h1>
          <p className="text-sm text-ink-2">Drag a lead to change its stage. Closed columns show the last 30 days.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <div className="relative w-56">
            <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-3" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter cards"
              className="h-9 w-full rounded-lg border border-line bg-surface pl-9 pr-3 text-sm outline-none focus:border-brand" />
          </div>
          <select value={owner} onChange={(e) => setOwner(e.target.value)} className="h-9 rounded-lg border border-line bg-surface px-2.5 text-[13px]" aria-label="Owner">
            <option value="">Everyone</option>
            {team.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
          </select>
          <select value={source} onChange={(e) => setSource(e.target.value)} className="h-9 rounded-lg border border-line bg-surface px-2.5 text-[13px]" aria-label="Source">
            <option value="">All sources</option>
            <option>Meta</option><option>Google</option><option>Website</option><option>Referral</option><option>Import</option><option>Manual</option>
          </select>
        </div>
      </div>

      <div className="-mx-4 overflow-x-auto px-4 pb-4 md:-mx-6 md:px-6">
        <div className="flex min-w-max gap-3">
          {columns.map((col) => {
            const closed = CLOSED_STAGES.includes(col.key);
            return (
              <section
                key={col.key}
                onDragOver={(e) => { e.preventDefault(); setOver(col.key); }}
                onDragLeave={() => setOver((o) => (o === col.key ? null : o))}
                onDrop={() => drop(col.key)}
                className={cx(
                  "flex h-[calc(100dvh-210px)] w-[272px] shrink-0 flex-col rounded-2xl border transition-colors",
                  over === col.key ? "border-brand bg-brand-softer" : "border-line bg-surface-2/60",
                )}
              >
                <header className="flex items-center gap-2 px-3.5 pb-2 pt-3">
                  <span className="size-2.5 rounded-full" style={{ background: col.color }} />
                  <h2 className="text-[13.5px] font-semibold">{col.key}</h2>
                  <span className="ml-auto rounded-md bg-surface px-1.5 py-0.5 text-xs font-medium text-ink-2 ring-1 ring-line tnum">{col.cards.length}</span>
                </header>
                <div className="mx-3.5 mb-2 h-0.5 rounded-full" style={{ background: col.color, opacity: 0.5 }} />
                <div className="flex flex-1 flex-col gap-2 overflow-y-auto px-2.5 pb-3">
                  {!items && Array.from({ length: 3 }).map((_, i) => <div key={i} className="h-24 animate-pulse rounded-xl bg-line" />)}
                  {col.cards.map((c) => {
                    const od = !closed && fmt.overdue(c.nextFollowUp);
                    const td = !closed && fmt.today(c.nextFollowUp);
                    return (
                      <article
                        key={c.id}
                        draggable
                        onDragStart={(e) => { setDragId(c.id); e.dataTransfer.effectAllowed = "move"; }}
                        onDragEnd={() => { setDragId(null); setOver(null); }}
                        onClick={() => panel.open(c.id)}
                        className={cx(
                          "cursor-grab rounded-xl border border-line bg-surface p-3 shadow-[0_1px_2px_rgb(23_32_51/0.05)] transition hover:border-line-strong hover:shadow-pop active:cursor-grabbing",
                          dragId === c.id && "opacity-40",
                        )}
                      >
                        <div className="flex items-start gap-2">
                          <p className="min-w-0 flex-1 truncate text-[13.5px] font-semibold">{c.fullName}</p>
                          <SourceMark source={c.source} size={15} />
                        </div>
                        <p className="mt-0.5 truncate text-xs text-ink-3">{c.course ?? c.phone ?? "No course yet"}</p>
                        {closed && c.outcomeReason && <p className="mt-1.5 truncate text-xs text-ink-2">{c.outcomeReason}</p>}
                        <div className="mt-2.5 flex items-center gap-2 text-xs text-ink-2">
                          {!closed && (
                            <span className={cx("inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 tnum", od ? "bg-red-500/10 font-medium text-danger" : td ? "bg-amber-500/10 font-medium text-warn" : "bg-surface-2")}>
                              <CalendarClock size={12} />{c.nextFollowUp ? (td ? "Today" : fmt.date(c.nextFollowUp)) : "No follow-up"}
                            </span>
                          )}
                          <span className="inline-flex items-center gap-1 tnum" title="Call attempts"><PhoneCall size={12} />{c.callAttempts}</span>
                          {c.owner && <Avatar name={c.owner.name} color={c.owner.color} size={20} className="ml-auto" />}
                        </div>
                      </article>
                    );
                  })}
                  {items && col.cards.length === 0 && (
                    <p className="rounded-xl border border-dashed border-line-strong px-3 py-5 text-center text-xs text-ink-3">Drop a lead here</p>
                  )}
                </div>
              </section>
            );
          })}
        </div>
      </div>

      <Modal
        open={!!pending}
        onClose={() => setPending(null)}
        title={pending ? `Move ${pending.card.fullName} to ${pending.stage}?` : ""}
        footer={<><Button variant="ghost" onClick={() => setPending(null)}>Cancel</Button><Button variant="primary" onClick={() => { if (pending) move(pending.card, pending.stage); setPending(null); }}>Move to {pending?.stage}</Button></>}
      >
        <p className="text-sm text-ink-2">
          This closes the lead. The {pending?.stage === "Enrolled" ? "enrolment" : "thank-you"} email goes out if one is set up, and the result is reported back to
          {pending?.card.source === "Google" ? " Google Ads" : pending?.card.source === "Meta" ? " Meta" : " the ad platform"} when that integration is on.
          To pick a specific outcome reason, open the lead instead.
        </p>
      </Modal>
    </div>
  );
}
