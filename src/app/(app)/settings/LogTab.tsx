"use client";
import { useState } from "react";
import { RefreshCw } from "lucide-react";
import { Button, SourceMark, api, cx, useToast } from "@/components/ui";
import { useContactPanel, useFmt } from "@/components/workspace";
import { Panel } from "./SettingsView";

type Ref = { id: string; fullName: string } | null;
export type Logs = {
  webhooks: { id: string; platform: string; status: string; error: string | null; contactId: string | null; createdAt: string }[];
  syncs: { id: string; platform: string; eventName: string; stage: string; status: string; error: string | null; attempts: number; createdAt: string; contact: Ref }[];
  emails: { id: string; to: string; subject: string; status: string; error: string | null; createdAt: string; contact: Ref }[];
};

const tone = (s: string) =>
  ["sent", "created"].includes(s) ? "bg-green-500/10 text-ok" : ["failed", "error"].includes(s) ? "bg-red-500/10 text-danger" : ["merged", "duplicate"].includes(s) ? "bg-sky-500/10 text-sky-600 dark:text-sky-400" : "bg-amber-500/10 text-warn";
const LABEL: Record<string, string> = { skipped: "waiting", preview: "not sent", merged: "repeat enquiry" };

export function LogTab({ logs, onRetry }: { logs: Logs; onRetry: () => void }) {
  const [tab, setTab] = useState<"in" | "sync" | "email">("in");
  const fmt = useFmt();
  const panel = useContactPanel();
  const toast = useToast();
  const retry = async (id: string) => {
    const r = await api<{ status: string; error?: string }>(`/api/sync/${id}`, { method: "POST" });
    toast(r.status === "sent" ? "Sent" : r.error || "Not sent", r.status === "sent" ? "ok" : "error");
    onRetry();
  };
  const Badge = ({ s }: { s: string }) => <span className={cx("rounded-full px-2 py-0.5 text-[11px] font-medium capitalize", tone(s))}>{LABEL[s] ?? s}</span>;

  return (
    <Panel title="Delivery log" sub="The last 40 leads received, results sent to ad platforms, and emails.">
      <div className="mb-4 flex gap-1 rounded-lg border border-line p-0.5 sm:w-fit">
        {([["in", "Leads received"], ["sync", "Sent to ad platforms"], ["email", "Emails"]] as const).map(([k, l]) => (
          <button key={k} onClick={() => setTab(k)} className={cx("rounded-md px-3 py-1.5 text-[13px]", tab === k ? "bg-ink font-medium text-surface" : "text-ink-2")}>{l}</button>
        ))}
      </div>
      <ul className="divide-y divide-line rounded-xl border border-line">
        {tab === "in" && logs.webhooks.map((w) => (
          <li key={w.id} className="flex items-center gap-3 px-4 py-2.5 text-sm">
            <SourceMark source={w.platform === "meta" ? "Meta" : "Google"} size={18} />
            <span className="w-36 text-xs text-ink-3 tnum">{fmt.dateTime(w.createdAt)}</span>
            <Badge s={w.status} />
            <span className="min-w-0 flex-1 truncate text-xs text-ink-2">{w.error}</span>
            {w.contactId && <Button size="sm" variant="ghost" onClick={() => panel.open(w.contactId!)}>Open lead</Button>}
          </li>
        ))}
        {tab === "sync" && logs.syncs.map((s) => (
          <li key={s.id} className="flex items-center gap-3 px-4 py-2.5 text-sm">
            <SourceMark source={s.platform === "meta" ? "Meta" : "Google"} size={18} />
            <span className="w-36 text-xs text-ink-3 tnum">{fmt.dateTime(s.createdAt)}</span>
            <button className="min-w-0 truncate font-medium hover:underline" onClick={() => s.contact && panel.open(s.contact.id)}>{s.contact?.fullName}</button>
            <span className="text-xs text-ink-3">{s.eventName}</span>
            <Badge s={s.status} />
            <span className="min-w-0 flex-1 truncate text-xs text-ink-2">{s.error}</span>
            {s.status !== "sent" && <Button size="sm" icon={<RefreshCw size={13} />} onClick={() => retry(s.id)}>Retry</Button>}
          </li>
        ))}
        {tab === "email" && logs.emails.map((e) => (
          <li key={e.id} className="flex items-center gap-3 px-4 py-2.5 text-sm">
            <span className="w-36 text-xs text-ink-3 tnum">{fmt.dateTime(e.createdAt)}</span>
            <button className="truncate font-medium hover:underline" onClick={() => e.contact && panel.open(e.contact.id)}>{e.contact?.fullName ?? e.to}</button>
            <span className="min-w-0 flex-1 truncate text-xs text-ink-2">{e.subject}</span>
            <Badge s={e.status} />
          </li>
        ))}
        {((tab === "in" && !logs.webhooks.length) || (tab === "sync" && !logs.syncs.length) || (tab === "email" && !logs.emails.length)) && (
          <li className="px-4 py-8 text-center text-sm text-ink-2">Nothing here yet.</li>
        )}
      </ul>
    </Panel>
  );
}
