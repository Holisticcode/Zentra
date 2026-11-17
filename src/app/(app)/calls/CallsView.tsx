"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { PhoneIncoming, PhoneOutgoing, Play } from "lucide-react";
import { Avatar, Card, Select, api, cx, useToast } from "@/components/ui";
import { useContactPanel, useWorkspace } from "@/components/workspace";

type CallRow = {
  c: { id: string; contactId: string | null; memberId: string | null; direction: string; toNumber: string | null; fromNumber: string | null; startedAt: string; durationSec: number; outcome: string | null; recordingUrl: string | null; summary: string | null; provider: string };
  contactName: string | null; memberName: string | null; memberColor: string | null;
};
type Data = {
  rows: CallRow[]; stats: { total: number; connected: number; talk: number; inbound: number; leads: number };
  perMember: { memberId: string | null; name: string | null; color: string | null; n: number; talk: number }[]; perDay: { day: string; n: number }[];
};
const dur = (s: number) => (s >= 3600 ? `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m` : `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, "0")}s`);
const RANGES: [string, string, number][] = [["today", "Today", 0], ["7d", "Last 7 days", 6], ["30d", "Last 30 days", 29], ["90d", "Last 90 days", 89]];

export function CallsView() {
  const ws = useWorkspace();
  const toast = useToast();
  const panel = useContactPanel();
  const [range, setRange] = useState("7d");
  const [member, setMember] = useState("");
  const [dir, setDir] = useState("");
  const [data, setData] = useState<Data | null>(null);
  const all = (ws.me.perms.calls ?? 0) >= 2;

  const load = useCallback(() => {
    const days = RANGES.find((r) => r[0] === range)![2];
    const from = new Date(); from.setHours(0, 0, 0, 0); from.setDate(from.getDate() - days);
    const p = new URLSearchParams({ from: from.toISOString(), to: new Date(Date.now() + 60000).toISOString(), ...(member ? { member } : {}), ...(dir ? { direction: dir } : {}) });
    api<Data>(`/api/calls?${p}`).then(setData).catch((e) => toast(e.message, "error"));
  }, [range, member, dir, toast]);
  useEffect(() => { load(); }, [load]);

  const s = data?.stats;
  return (
    <div className="mx-auto flex max-w-[1400px] flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[26px] font-semibold tracking-tight">Calls</h1>
          <p className="text-sm text-ink-2">Every call — logged in Zentra, or sent by your phone system or AI calling agent (<Link href="/settings?tab=api" className="text-brand-ink hover:underline">connect one</Link>).</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Select aria-label="Period" value={range} onChange={(e) => setRange(e.target.value)} className="!w-40">{RANGES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select>
          {all && <Select aria-label="Agent" value={member} onChange={(e) => setMember(e.target.value)} className="!w-44"><option value="">Everyone</option>{ws.team.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</Select>}
          <Select aria-label="Direction" value={dir} onChange={(e) => setDir(e.target.value)} className="!w-36"><option value="">In & out</option><option value="outbound">Outbound</option><option value="inbound">Inbound</option></Select>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        {[["Calls", s?.total ?? "—"], ["Connected", s ? `${s.total ? Math.round((s.connected / s.total) * 100) : 0}%` : "—"], ["Talk time", s ? dur(s.talk) : "—"], ["Avg. call", s?.connected ? dur(Math.round(s.talk / s.connected)) : "—"], ["Leads reached", s?.leads ?? "—"]].map(([k, v]) => (
          <Card key={String(k)} className="px-4 py-3"><p className="text-[12.5px] text-ink-2">{k}</p><p className="text-[22px] font-semibold tnum">{v}</p></Card>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
        <Card className="p-5">
          <h2 className="mb-3 text-[15px] font-semibold">Calls per day</h2>
          <div className="h-48">
            {data?.perDay.length ? (
              <ResponsiveContainer>
                <BarChart data={data.perDay.map((d) => ({ ...d, label: new Date(d.day + "T00:00:00").toLocaleDateString("en-AU", { day: "numeric", month: "short" }) }))} margin={{ left: -20, right: 4 }}>
                  <CartesianGrid vertical={false} stroke="var(--line)" />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: "var(--ink-3)" }} axisLine={false} tickLine={false} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: "var(--ink-3)" }} axisLine={false} tickLine={false} />
                  <Tooltip cursor={{ fill: "var(--surface-2)" }} contentStyle={{ borderRadius: 10, border: "1px solid var(--line)", background: "var(--surface)", fontSize: 12 }} formatter={(v: number) => [v, "Calls"]} />
                  <Bar dataKey="n" fill="var(--brand)" radius={[4, 4, 0, 0]} maxBarSize={28} isAnimationActive={false} />
                </BarChart>
              </ResponsiveContainer>
            ) : <p className="pt-16 text-center text-sm text-ink-2">No calls in this period.</p>}
          </div>
        </Card>
        <Card className="overflow-hidden">
          <h2 className="px-5 pb-2 pt-4 text-[15px] font-semibold">By agent</h2>
          <ul className="divide-y divide-line">
            {data?.perMember.map((m) => (
              <li key={m.memberId ?? "none"} className="flex items-center gap-3 px-5 py-2.5 text-[13.5px]">
                <Avatar name={m.name ?? "Unassigned"} color={m.color} size={26} />
                <span className="min-w-0 flex-1 truncate">{m.name ?? "Not matched to anyone"}</span>
                <span className="tnum text-ink-2">{m.n} calls · {dur(m.talk)}</span>
              </li>
            ))}
            {data && !data.perMember.length && <li className="px-5 py-8 text-center text-sm text-ink-2">No calls yet.</li>}
          </ul>
        </Card>
      </div>

      <Card className="overflow-hidden">
        <div className="relative overflow-x-auto">
          <table className="w-full min-w-[900px] text-[13.5px]">
            <thead className="bg-surface-2/70 text-[12.5px] text-ink-2">
              <tr><th className="px-4 py-2.5 text-left font-semibold">When</th><th className="px-3 text-left font-semibold">Lead</th><th className="px-3 text-left font-semibold">Agent</th><th className="px-3 text-left font-semibold">Number</th><th className="px-3 text-right font-semibold">Duration</th><th className="px-3 text-left font-semibold">Outcome</th><th className="px-3 text-left font-semibold">Notes</th><th className="px-3 text-left font-semibold">Source</th></tr>
            </thead>
            <tbody className="divide-y divide-line">
              {data?.rows.map(({ c, contactName, memberName, memberColor }) => (
                <tr key={c.id} className="hover:bg-surface-2/50">
                  <td className="whitespace-nowrap px-4 py-2.5"><span className="flex items-center gap-2">{c.direction === "inbound" ? <PhoneIncoming size={14} className="text-sky-600" /> : <PhoneOutgoing size={14} className="text-ink-3" />}{new Date(c.startedAt).toLocaleString("en-AU", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}</span></td>
                  <td className="px-3">{c.contactId ? <button onClick={() => panel.open(c.contactId!)} className="font-medium hover:underline">{contactName}</button> : <span className="text-ink-3">Unknown caller</span>}</td>
                  <td className="px-3">{memberName ? <span className="flex items-center gap-1.5"><Avatar name={memberName} color={memberColor} size={20} />{memberName}</span> : "—"}</td>
                  <td className="px-3 tnum text-ink-2">{c.direction === "inbound" ? c.fromNumber : c.toNumber}</td>
                  <td className={cx("px-3 text-right tnum", !c.durationSec && "text-ink-3")}>{c.durationSec ? dur(c.durationSec) : c.provider === "manual" ? "logged" : "no answer"}</td>
                  <td className="px-3">{c.outcome ?? "—"}</td>
                  <td className="max-w-72 px-3"><span className="line-clamp-2 text-ink-2">{c.summary ?? ""}</span>{c.recordingUrl && /^https?:\/\//.test(c.recordingUrl) && <a href={c.recordingUrl} target="_blank" rel="noreferrer" className="mt-0.5 inline-flex items-center gap-1 text-[12px] text-brand-ink hover:underline"><Play size={11} /> Recording</a>}</td>
                  <td className="px-3 text-[12px] text-ink-3">{c.provider === "manual" ? "Zentra" : c.provider}</td>
                </tr>
              ))}
              {data && !data.rows.length && <tr><td colSpan={8} className="px-4 py-12 text-center text-ink-2">No calls in this period. Calls logged from a lead&apos;s “Log call” pad appear here too.</td></tr>}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
