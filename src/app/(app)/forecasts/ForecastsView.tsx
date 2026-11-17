"use client";
import { useCallback, useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, Plus, Trash2 } from "lucide-react";
import { Avatar, Button, Card, Input, Label, Modal, Select, api, cx, useToast } from "@/components/ui";
import { useWorkspace } from "@/components/workspace";
import type { ForecastReport } from "@/lib/analytics";
import { useMoney } from "../dashboard/SalesWidgets";

const METRICS = [
  { key: "leads", label: "Leads", money: false }, { key: "enrolments", label: "Enrolments", money: false },
  { key: "revenue", label: "Revenue", money: true }, { key: "calls", label: "Calls", money: false },
] as const;
const shift = (p: string, n: number) => { const [y, m] = p.split("-").map(Number); const d = new Date(Date.UTC(y, m - 1 + n, 1)); return d.toISOString().slice(0, 7); };
const thisMonth = () => new Date().toLocaleDateString("en-CA").slice(0, 7);

export function ForecastsView() {
  const ws = useWorkspace();
  const toast = useToast();
  const money = useMoney();
  const [period, setPeriod] = useState(thisMonth());
  const [metric, setMetric] = useState<(typeof METRICS)[number]["key"]>("enrolments");
  const [data, setData] = useState<ForecastReport | null>(null);
  const [revenueOpen, setRevenueOpen] = useState(false);
  const canEdit = (ws.me.perms.forecasts ?? 0) >= 2;
  const m = METRICS.find((x) => x.key === metric)!;
  const fmt = (n: number) => (m.money ? money(n) : n.toLocaleString("en-AU"));

  const load = useCallback(() => api<ForecastReport>(`/api/forecasts?period=${period}`).then(setData).catch((e) => toast(e.message, "error")), [period, toast]);
  useEffect(() => { load(); }, [load]);

  const setTarget = async (scope: string, scopeId: string, value: string) => {
    try { await api("/api/forecasts", { method: "POST", json: { period, metric, scope, scopeId, value: value === "" ? null : Number(value) } }); load(); }
    catch (e) { toast((e as Error).message, "error"); }
  };
  const copyLast = async () => {
    const prev = await api<ForecastReport>(`/api/forecasts?period=${shift(period, -1)}`);
    let n = 0;
    for (const r of prev.rows) for (const k of METRICS) {
      const t = r.metrics[k.key]?.target;
      if (t != null) { await api("/api/forecasts", { method: "POST", json: { period, metric: k.key, scope: r.scope, scopeId: r.scopeId, value: t } }); n++; }
    }
    toast(n ? `Copied ${n} forecasts from last month` : "Last month had no forecasts");
    load();
  };

  const label = new Date(period + "-01T00:00:00").toLocaleDateString("en-AU", { month: "long", year: "numeric" });
  const company = data?.rows.find((r) => r.scope === "company");
  const sections = [
    { title: "Departments", rows: data?.rows.filter((r) => r.scope === "department") ?? [] },
    { title: "People", rows: data?.rows.filter((r) => r.scope === "member") ?? [] },
  ];

  return (
    <div className="mx-auto flex max-w-[1200px] flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[26px] font-semibold tracking-tight">Forecasts</h1>
          <p className="text-sm text-ink-2">{canEdit ? "Set what each department and person should achieve this month, then watch how much they meet or exceed it." : "What each department and person is expected to achieve, and how they're tracking."}</p>
        </div>
        <div className="flex items-center gap-1">
          <Button variant="ghost" size="sm" onClick={() => setPeriod(shift(period, -1))} aria-label="Previous month"><ChevronLeft size={17} /></Button>
          <span className="min-w-36 text-center font-semibold">{label}</span>
          <Button variant="ghost" size="sm" onClick={() => setPeriod(shift(period, 1))} aria-label="Next month"><ChevronRight size={17} /></Button>
          {canEdit && <Button size="sm" onClick={copyLast} className="ml-2">Copy last month</Button>}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {METRICS.map((x) => {
          const v = company?.metrics[x.key];
          const pct = v?.target ? v.achieved / v.target : null;
          return (
            <button key={x.key} onClick={() => setMetric(x.key)} className={cx("rounded-2xl border bg-surface p-4 text-left transition-colors", metric === x.key ? "border-brand ring-2 ring-brand/20" : "border-line hover:border-line-strong")}>
              <p className="text-[13px] font-medium text-ink-2">{x.label}</p>
              <p className="mt-1 text-[24px] font-semibold tnum">{v ? (x.money ? money(v.achieved, true) : v.achieved) : "—"}</p>
              <p className="text-[12.5px] text-ink-3">{v?.target != null ? <>of {x.money ? money(v.target, true) : v.target} forecast · <span className={cx("font-semibold", pct! >= 1 ? "text-ok" : "text-ink-2")}>{Math.round(pct! * 100)}%</span></> : "No company forecast"}</p>
            </button>
          );
        })}
      </div>

      {!data ? <p className="py-10 text-center text-sm text-ink-2">Loading…</p> : (
        <Card className="overflow-hidden">
          <div className="relative overflow-x-auto">
            <table className="w-full min-w-[760px] text-sm">
              <thead className="bg-surface-2/70 text-[12.5px] text-ink-2">
                <tr><th className="px-4 py-2.5 text-left font-semibold">{m.label} · {label}</th><th className="w-40 px-3 text-right font-semibold">Forecast</th><th className="px-3 text-right font-semibold">Achieved</th><th className="w-[34%] px-4 text-left font-semibold">Progress</th></tr>
              </thead>
              <tbody className="divide-y divide-line">
                {company && <Row r={company} metric={metric} fmt={fmt} canEdit={canEdit} onSet={setTarget} strong />}
                {sections.map((sec) => sec.rows.length > 0 && [
                  <tr key={sec.title}><td colSpan={4} className="bg-surface-2/40 px-4 py-1.5 text-[11.5px] font-semibold tracking-wide text-ink-3">{sec.title.toUpperCase()}</td></tr>,
                  ...sec.rows.map((r) => <Row key={r.scope + r.scopeId} r={r} metric={metric} fmt={fmt} canEdit={canEdit} onSet={setTarget} />),
                ])}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-dashed border-line px-4 py-3 text-[13px] text-ink-2">
        <span>Leads count when created, enrolments when moved to Enrolled, calls from Zentra and your call integration, revenue from payments received (integration or manual entry).</span>
        {canEdit && <Button size="sm" onClick={() => setRevenueOpen(true)}>Payments this month</Button>}
      </div>
      {revenueOpen && <RevenueModal period={period} onClose={() => { setRevenueOpen(false); load(); }} />}
    </div>
  );
}

type Row = ForecastReport["rows"][number];
function Row({ r, metric, fmt, canEdit, onSet, strong }: { r: Row & { color?: unknown }; metric: string; fmt: (n: number) => string; canEdit: boolean; onSet: (scope: string, id: string, v: string) => void; strong?: boolean }) {
  const v = r.metrics[metric];
  const [val, setVal] = useState(v?.target != null ? String(v.target) : "");
  useEffect(() => setVal(v?.target != null ? String(v.target) : ""), [v?.target]);
  const pct = v?.target ? v.achieved / v.target : null;
  const over = v?.target != null ? v.achieved - v.target : 0;
  return (
    <tr className={cx(strong && "bg-brand-softer/60")}>
      <td className={cx("px-4 py-2.5", strong && "font-semibold")}>
        <span className="flex items-center gap-2">{r.scope === "member" && <Avatar name={r.label} color={(r as { color?: string }).color} size={24} />}{r.label}</span>
      </td>
      <td className="px-3 text-right">
        {canEdit ? (
          <Input aria-label={`Forecast for ${r.label}`} type="number" min={0} value={val} placeholder="—" onChange={(e) => setVal(e.target.value)}
            onBlur={() => val !== (v?.target != null ? String(v.target) : "") && onSet(r.scope, r.scopeId, val)}
            onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()} className="!h-8 text-right tnum" />
        ) : <span className="tnum">{v?.target != null ? fmt(v.target) : "—"}</span>}
      </td>
      <td className="px-3 text-right font-semibold tnum">{fmt(v?.achieved ?? 0)}</td>
      <td className="px-4">
        {pct == null ? <span className="text-[12.5px] text-ink-3">No forecast</span> : (
          <div className="flex items-center gap-3">
            <div className="relative h-2 flex-1 overflow-hidden rounded-full bg-surface-2">
              <div className={cx("h-full rounded-full", pct >= 1 ? "bg-ok" : pct >= 0.7 ? "bg-brand" : "bg-amber-500")} style={{ width: `${Math.min(100, pct * 100)}%` }} />
            </div>
            <span className={cx("w-36 text-right text-[12.5px] tnum", over >= 0 ? "font-semibold text-ok" : "text-ink-2")}>
              {over > 0 ? `Exceeded by ${fmt(over)}` : over === 0 ? "Met exactly" : `${Math.round(pct * 100)}% · ${fmt(-over)} short`}
            </span>
          </div>
        )}
      </td>
    </tr>
  );
}

type Rev = { r: { id: string; amount: string; receivedOn: string; reference: string | null; note: string | null; source: string }; contactName: string | null; memberName: string | null };
function RevenueModal({ period, onClose }: { period: string; onClose: () => void }) {
  const ws = useWorkspace();
  const money = useMoney();
  const toast = useToast();
  const [rows, setRows] = useState<Rev[] | null>(null);
  const [f, setF] = useState({ amount: "", receivedOn: new Date().toLocaleDateString("en-CA"), memberId: "", reference: "", note: "" });
  const load = () => api<Rev[]>(`/api/revenue?period=${period}`).then(setRows);
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const add = async () => { try { await api("/api/revenue", { method: "POST", json: f }); setF({ ...f, amount: "", reference: "", note: "" }); load(); } catch (e) { toast((e as Error).message, "error"); } };
  const del = async (id: string) => { await api(`/api/revenue?id=${id}`, { method: "DELETE" }); load(); };
  return (
    <Modal open onClose={onClose} title="Payments received" width={640} footer={<Button variant="primary" onClick={onClose}>Done</Button>}>
      <p className="mb-3 text-sm text-ink-2">Once your billing system sends payments through the API (Config → API & integrations), they appear here automatically. Until then, add them by hand.</p>
      <ul className="mb-4 max-h-64 divide-y divide-line overflow-y-auto rounded-xl border border-line">
        {rows?.map(({ r, contactName, memberName }) => (
          <li key={r.id} className="flex items-center gap-3 px-3 py-2 text-sm">
            <span className="w-24 text-ink-2 tnum">{r.receivedOn}</span>
            <span className="min-w-0 flex-1 truncate">{[contactName, memberName, r.reference, r.note].filter(Boolean).join(" · ") || r.source}</span>
            <span className="font-semibold tnum">{money(Number(r.amount))}</span>
            {r.source === "manual" && <button onClick={() => del(r.id)} className="text-ink-3 hover:text-danger" aria-label="Delete payment"><Trash2 size={14} /></button>}
          </li>
        ))}
        {rows?.length === 0 && <li className="px-3 py-6 text-center text-sm text-ink-2">No payments this month.</li>}
      </ul>
      <form className="grid gap-2 sm:grid-cols-[110px_140px_1fr_auto]" onSubmit={(e) => { e.preventDefault(); add(); }}>
        <div><Label>Amount</Label><Input type="number" step="0.01" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} /></div>
        <div><Label>Date</Label><Input type="date" value={f.receivedOn} onChange={(e) => setF({ ...f, receivedOn: e.target.value })} /></div>
        <div><Label>Credited to</Label><Select value={f.memberId} onChange={(e) => setF({ ...f, memberId: e.target.value })}><option value="">Company</option>{ws.team.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</Select></div>
        <div className="flex items-end"><Button variant="primary" icon={<Plus size={14} />} disabled={!f.amount}>Add</Button></div>
        <div className="sm:col-span-4"><Input placeholder="Reference or note (optional)" value={f.reference} onChange={(e) => setF({ ...f, reference: e.target.value })} /></div>
      </form>
    </Modal>
  );
}
