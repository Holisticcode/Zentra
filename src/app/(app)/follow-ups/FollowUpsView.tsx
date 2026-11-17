"use client";
import { useCallback, useEffect, useState } from "react";
import { Clock, Phone, PhoneCall } from "lucide-react";
import { Avatar, Card, Empty, SourceMark, StagePill, api, cx, hueFor, notifyChanged, useOnChanged, useToast } from "@/components/ui";
import { useContactPanel, useFmt } from "@/components/workspace";
import type { ContactRow } from "@/lib/queries";

const GROUPS = [
  { key: "overdue", title: "Overdue", sub: "Missed follow-ups — call these first", tone: "danger" },
  { key: "today", title: "Today", sub: "Scheduled for today", tone: "brand" },
  { key: "uncalled", title: "Not called yet", sub: "New leads waiting for a first call", tone: "warn" },
  { key: "upcoming", title: "Coming up", sub: "Later follow-ups", tone: "muted" },
] as const;

export function FollowUpsView() {
  const [data, setData] = useState<Record<string, { items: ContactRow[]; total: number }>>({});
  const panel = useContactPanel();
  const fmt = useFmt();
  const toast = useToast();

  const load = useCallback(() => {
    Promise.all(
      GROUPS.map((g) =>
        api<{ items: ContactRow[]; total: number }>(`/api/contacts?followup=${g.key}&sort=${g.key === "uncalled" ? "createdAt" : "nextFollowUp"}&dir=asc&per=100`).then((r) => [g.key, r] as const),
      ),
    ).then((rows) => setData(Object.fromEntries(rows)));
  }, []);
  useEffect(load, [load]);
  useOnChanged(load);

  const snooze = async (c: ContactRow, days: number) => {
    const d = new Date(); d.setDate(d.getDate() + days); d.setHours(10, 0, 0, 0);
    await api(`/api/contacts/${c.id}`, { method: "PATCH", json: { nextFollowUp: d.toISOString() } });
    toast(`${c.fullName} moved to ${fmt.date(d)}`);
    notifyChanged();
  };

  const loaded = Object.keys(data).length === GROUPS.length;
  const empty = loaded && GROUPS.every((g) => !data[g.key]?.total);

  return (
    <div className="mx-auto flex max-w-[1100px] flex-col gap-5">
      <div>
        <h1 className="text-[26px] font-semibold tracking-tight">Follow-ups</h1>
        <p className="text-sm text-ink-2">Everyone who needs a call, in the order to call them.</p>
      </div>
      {empty && <Card><Empty title="You're all caught up">No follow-ups are due. New Meta and Google leads will appear under “Not called yet”.</Empty></Card>}
      {GROUPS.map((g) => {
        const d = data[g.key];
        if (loaded && !d?.total) return null;
        return (
          <section key={g.key}>
            <div className="mb-2 flex items-baseline gap-2">
              <h2 className={cx("text-[15px] font-semibold", g.tone === "danger" && "text-danger", g.tone === "warn" && "text-warn")}>{g.title}</h2>
              <span className="text-sm text-ink-3 tnum">{d?.total ?? ""}</span>
              <span className="text-xs text-ink-3">· {g.sub}</span>
            </div>
            <Card className="divide-y divide-line">
              {!d && <div className="h-16 animate-pulse" />}
              {d?.items.map((c) => (
                <div key={c.id} className="flex flex-wrap items-center gap-3 px-4 py-2.5 hover:bg-surface-2 sm:flex-nowrap">
                  <button onClick={() => panel.open(c.id)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
                    <Avatar name={c.fullName} color={hueFor(c.fullName)} size={34} />
                    <span className="min-w-0">
                      <span className="flex items-center gap-1.5 text-sm font-semibold"><span className="truncate">{c.fullName}</span><SourceMark source={c.source} size={14} /></span>
                      <span className="block truncate text-xs text-ink-3">
                        {c.course ?? "No course"} · {c.callAttempts} call{c.callAttempts === 1 ? "" : "s"}{c.bestTimeToCall ? ` · prefers ${c.bestTimeToCall.toLowerCase()}` : ""}
                      </span>
                    </span>
                  </button>
                  <StagePill stage={c.stage} />
                  <span className={cx("w-24 text-right text-xs tnum", g.key === "overdue" ? "font-medium text-danger" : "text-ink-2")}>
                    {g.key === "uncalled" ? `Added ${fmt.date(c.createdAt)}` : fmt.date(c.nextFollowUp)}
                  </span>
                  <div className="flex items-center gap-1">
                    <button onClick={() => snooze(c, 1)} title="Push to tomorrow" className="inline-flex h-8 items-center gap-1 rounded-lg px-2 text-xs text-ink-2 hover:bg-surface hover:text-ink"><Clock size={13} />Tomorrow</button>
                    {c.phone && <a href={`tel:${c.phone}`} aria-label={`Call ${c.fullName}`} className="inline-flex size-8 items-center justify-center rounded-lg text-ink-2 hover:bg-surface hover:text-ink"><Phone size={15} /></a>}
                    <button onClick={() => panel.open(c.id)} className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-brand px-2.5 text-xs font-medium text-white hover:brightness-110"><PhoneCall size={13} />Open</button>
                  </div>
                </div>
              ))}
            </Card>
          </section>
        );
      })}
    </div>
  );
}
