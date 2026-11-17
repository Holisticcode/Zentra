"use client";
import { Fragment, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ChevronDown, ChevronRight, Wallet } from "lucide-react";
import { Button, Card, Input, Modal, Select, SourceMark, api, cx, useToast } from "@/components/ui";
import { useWorkspace } from "@/components/workspace";
import type { CampaignData } from "@/lib/analytics";
import { useMoney } from "../dashboard/SalesWidgets";

const thisMonth = () => new Date().toLocaleDateString("en-CA").slice(0, 7);
const shift = (p: string, n: number) => { const [y, m] = p.split("-").map(Number); return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7); };
const RANGES: [string, string, number][] = [["this", "This month", 0], ["3m", "Last 3 months", -2], ["6m", "Last 6 months", -5], ["12m", "Last 12 months", -11]];
const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : "—");

export function CampaignsView() {
  const ws = useWorkspace();
  const money = useMoney();
  const toast = useToast();
  const [range, setRange] = useState("3m");
  const [data, setData] = useState<CampaignData | null>(null);
  const [openRows, setOpenRows] = useState<Set<string>>(new Set());
  const [spendOpen, setSpendOpen] = useState(false);
  const canSpend = (ws.me.perms.campaigns ?? 0) >= 2;
  const to = thisMonth(), from = shift(to, RANGES.find((r) => r[0] === range)![2]);

  const load = useCallback(() => api<CampaignData>(`/api/campaigns?from=${from}&to=${to}`).then(setData).catch((e) => toast(e.message, "error")), [from, to, toast]);
  useEffect(() => { load(); }, [load]);
  const toggle = (c: string) => setOpenRows((s) => { const n = new Set(s); if (n.has(c)) n.delete(c); else n.add(c); return n; });
  const tot = (data?.rows ?? []).reduce((a, r) => ({ leads: a.leads + r.leads, contacted: a.contacted + r.contacted, enrolled: a.enrolled + r.enrolled, lost: a.lost + r.lost, revenue: a.revenue + r.revenue, spend: a.spend + r.spend }), { leads: 0, contacted: 0, enrolled: 0, lost: 0, revenue: 0, spend: 0 });

  return (
    <div className="mx-auto flex max-w-[1400px] flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[26px] font-semibold tracking-tight">Campaigns</h1>
          <p className="text-sm text-ink-2">Every campaign&apos;s leads, conversion, revenue and cost — open a campaign to see its ad sets and ads.</p>
        </div>
        <div className="flex items-center gap-2">
          <Select aria-label="Period" value={range} onChange={(e) => setRange(e.target.value)} className="!w-44">{RANGES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select>
          {canSpend && <Button icon={<Wallet size={15} />} onClick={() => setSpendOpen(true)}>Ad spend</Button>}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        {[["Leads", String(tot.leads)], ["Contacted", pct(tot.contacted, tot.leads)], ["Enrolled", `${tot.enrolled} · ${pct(tot.enrolled, tot.leads)}`], ["Spend", tot.spend ? money(tot.spend, true) : "—"], ["Cost per lead", tot.spend && tot.leads ? money(tot.spend / tot.leads) : "—"]].map(([k, v]) => (
          <Card key={k} className="px-4 py-3"><p className="text-[12.5px] text-ink-2">{k}</p><p className="text-[22px] font-semibold tnum">{v}</p></Card>
        ))}
      </div>

      <Card className="overflow-hidden">
        <div className="relative overflow-x-auto">
          <table className="w-full min-w-[1000px] text-[13.5px]">
            <thead className="bg-surface-2/70 text-[12.5px] text-ink-2">
              <tr>
                <th className="px-4 py-2.5 text-left font-semibold">Campaign</th>
                {["Leads", "Contacted", "Interested", "Enrolled", "Enrol rate", "Lost", "Revenue", "Spend", "Cost / lead", "Cost / enrolment"].map((h) => <th key={h} className="px-3 text-right font-semibold">{h}</th>)}
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {data?.rows.map((r) => (
                <Fragment key={r.campaign}>
                  <tr className="hover:bg-surface-2/50">
                    <td className="px-4 py-2.5">
                      <button onClick={() => r.children.length && toggle(r.campaign)} className="flex items-center gap-2 text-left font-medium">
                        {r.children.length ? (openRows.has(r.campaign) ? <ChevronDown size={15} /> : <ChevronRight size={15} />) : <span className="w-[15px]" />}
                        <span className="flex gap-0.5">{r.sources.slice(0, 2).map((s) => <SourceMark key={s} source={s} size={15} />)}</span>
                        {r.campaign}
                      </button>
                    </td>
                    <Cells r={r} money={money} />
                  </tr>
                  {openRows.has(r.campaign) && r.children.map((c) => (
                    <tr key={r.campaign + c.campaign} className="bg-surface-2/40 text-[13px]">
                      <td className="py-2 pl-14 pr-4 text-ink-2">{c.campaign}</td>
                      <Cells r={{ ...c, spend: 0 }} money={money} child />
                    </tr>
                  ))}
                </Fragment>
              ))}
              {data && !data.rows.length && <tr><td colSpan={11} className="px-4 py-12 text-center text-ink-2">No campaign leads in this period. Campaign names come from Meta and Google lead forms, or the Ad Campaign field.</td></tr>}
            </tbody>
          </table>
        </div>
      </Card>
      <p className="text-xs text-ink-3">Enrol rate = enrolled ÷ leads created in the period. Revenue = payments linked to those leads. <Link href="/insights" className="underline-offset-2 hover:underline">More analysis in Insights</Link>.</p>
      {spendOpen && data && <SpendModal campaigns={data.rows.map((r) => r.campaign).filter((c) => c !== "(No campaign)")} spend={data.spendRows} onClose={() => { setSpendOpen(false); load(); }} />}
    </div>
  );
}

function Cells({ r, money, child }: { r: { leads: number; contacted: number; interested: number; enrolled: number; lost: number; revenue: number; spend: number }; money: (n: number, c?: boolean) => string; child?: boolean }) {
  return (
    <>
      <td className="px-3 text-right font-semibold tnum">{r.leads}</td>
      <td className="px-3 text-right tnum">{pct(r.contacted, r.leads)}</td>
      <td className="px-3 text-right tnum">{r.interested}</td>
      <td className="px-3 text-right tnum">{r.enrolled}</td>
      <td className={cx("px-3 text-right tnum", r.leads && r.enrolled / r.leads >= 0.1 && "font-semibold text-ok")}>{pct(r.enrolled, r.leads)}</td>
      <td className="px-3 text-right tnum text-ink-2">{r.lost}</td>
      <td className="px-3 text-right tnum">{r.revenue ? money(r.revenue, true) : "—"}</td>
      <td className="px-3 text-right tnum">{child ? "" : r.spend ? money(r.spend, true) : "—"}</td>
      <td className="px-3 text-right tnum">{!child && r.spend && r.leads ? money(r.spend / r.leads) : child ? "" : "—"}</td>
      <td className="px-3 text-right tnum">{!child && r.spend && r.enrolled ? money(r.spend / r.enrolled) : child ? "" : "—"}</td>
    </>
  );
}

function SpendModal({ campaigns, spend, onClose }: { campaigns: string[]; spend: CampaignData["spendRows"]; onClose: () => void }) {
  const toast = useToast();
  const [period, setPeriod] = useState(thisMonth());
  const [extra, setExtra] = useState("");
  const names = [...new Set([...campaigns, ...spend.map((s) => s.campaign)])].sort();
  const val = (c: string) => spend.find((s) => s.campaign.toLowerCase() === c.toLowerCase() && s.period === period)?.amount ?? "";
  const save = async (campaign: string, amount: string) => {
    try { await api("/api/campaigns", { method: "POST", json: { campaign, period, amount: amount === "" ? null : Number(amount) } }); toast("Saved"); }
    catch (e) { toast((e as Error).message, "error"); }
  };
  return (
    <Modal open onClose={onClose} title="Ad spend" width={520} footer={<Button variant="primary" onClick={onClose}>Done</Button>}>
      <div className="mb-3 flex items-center gap-2"><span className="text-sm text-ink-2">Month</span><Input type="month" value={period} onChange={(e) => setPeriod(e.target.value)} className="!w-44" /></div>
      <ul className="mb-3 max-h-80 divide-y divide-line overflow-y-auto rounded-xl border border-line">
        {names.map((c) => (
          <li key={c + period} className="flex items-center gap-3 px-3 py-2">
            <span className="min-w-0 flex-1 truncate text-sm">{c}</span>
            <Input aria-label={`Spend on ${c}`} type="number" min={0} step="0.01" defaultValue={val(c)} onBlur={(e) => e.target.value !== String(val(c)) && save(c, e.target.value)} className="!h-8 !w-32 text-right tnum" placeholder="0" />
          </li>
        ))}
      </ul>
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (extra.trim()) { save(extra.trim(), "0"); setExtra(""); } }}>
        <Input placeholder="Another campaign name" value={extra} onChange={(e) => setExtra(e.target.value)} />
        <Button disabled={!extra.trim()}>Add</Button>
      </form>
    </Modal>
  );
}
