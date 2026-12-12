"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Copy, Plus } from "lucide-react";
import { Button, Input, Label, Modal, Select, api, useToast } from "@/components/ui";
import type { getLicence } from "@/lib/platform";
import { Panel, fmtDay } from "../../../kit";

type Data = NonNullable<Awaited<ReturnType<typeof getLicence>>>;

const FREQ = [
  { key: "monthly", label: "Monthly", price: "priceMonthly" },
  { key: "quarterly", label: "Quarterly (3 months)", price: "priceQuarterly" },
  { key: "yearly", label: "Yearly", price: "priceYearly" },
  { key: "five_year", label: "Every 5 years", price: "priceFiveYear" },
] as const;
const METHODS = [["bank", "Bank transfer"], ["upi", "UPI"], ["cash", "Cash"], ["other", "Other"]] as const;
const label = (k: string) => (k === "one_time" ? "One-time cost" : k === "custom" ? "Custom dates" : FREQ.find((x) => x.key === k)?.label ?? k);
const PAY = { ok: "Up to date", due: "Due soon", overdue: "Overdue", blocked: "Stopped, unpaid" } as const;

/** Billing for one licence: how often and how much they pay, their payment page, and every payment so far. */
export function BillingPanel({ data, payUrl }: { data: Data; payUrl: string }) {
  const t = data.tenant;
  const router = useRouter();
  const toast = useToast();
  const [f, setF] = useState({
    frequency: t.billingFrequency, currency: t.billingCurrency,
    priceMonthly: t.priceMonthly ?? "", priceQuarterly: t.priceQuarterly ?? "", priceYearly: t.priceYearly ?? "", priceFiveYear: t.priceFiveYear ?? "",
    bankDetails: t.bankDetails ?? "", oneTimeCost: t.oneTimeCost ?? "", oneTimeLabel: t.oneTimeLabel ?? "",
  });
  const [busy, setBusy] = useState(false);
  const [recording, setRecording] = useState(false);

  const save = async () => {
    setBusy(true);
    try { await api("/api/platform/licences/" + t.id, { method: "PATCH", json: { billing: f } }); toast("Billing saved"); router.refresh(); }
    catch (e) { toast((e as Error).message, "error"); }
    setBusy(false);
  };
  const copy = () => { navigator.clipboard?.writeText(payUrl); toast("Payment page link copied"); };
  const priceOf = (k: string) => String((f as Record<string, string>)[FREQ.find((x) => x.key === k)?.price ?? ""] ?? "");

  return (
    <Panel title="Billing and payments" sub="How this company pays. The banner, the pay page and the 5-day stop all follow the valid-until date."
      actions={<Button size="sm" icon={<Plus size={14} />} onClick={() => setRecording(true)}>Record a payment received</Button>}>
      <div className="grid gap-6 p-5 lg:grid-cols-2">
        <form className="grid gap-3 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); save(); }}>
          <div><Label hint="Set again each time they pay">Paying</Label>
            <Select value={f.frequency} onChange={(e) => setF({ ...f, frequency: e.target.value })}>{FREQ.map((x) => <option key={x.key} value={x.key}>{x.label}</option>)}</Select></div>
          <div><Label>Currency</Label><Input value={f.currency} maxLength={3} onChange={(e) => setF({ ...f, currency: e.target.value.toUpperCase() })} /></div>
          {FREQ.map((x) => (
            <div key={x.key}><Label>{x.label} price</Label>
              <Input type="number" min={0} step="0.01" value={String(f[x.price] ?? "")} onChange={(e) => setF({ ...f, [x.price]: e.target.value })} placeholder="Not offered" /></div>
          ))}
          <div><Label hint="Optional. Leave blank for none">One-time cost</Label>
            <Input type="number" min={0} step="0.01" value={String(f.oneTimeCost ?? "")} onChange={(e) => setF({ ...f, oneTimeCost: e.target.value })} placeholder="None" /></div>
          <div><Label hint="Shown to the client">One-time cost for</Label>
            <Input value={f.oneTimeLabel} maxLength={80} onChange={(e) => setF({ ...f, oneTimeLabel: e.target.value })} placeholder="Setup and onboarding" /></div>
          {t.oneTimeCost && Number(t.oneTimeCost) > 0 && <p className="text-[12.5px] text-ink-3 sm:col-span-2">One-time cost: {t.oneTimePaid ? "paid" : "not paid yet. It is added to their first online payment."}</p>}
          <div className="sm:col-span-2"><Label hint="Shown on their payment page">Bank details for transfers</Label>
            <textarea value={f.bankDetails} onChange={(e) => setF({ ...f, bankDetails: e.target.value })} rows={3} placeholder={"Account name\nAccount number / IFSC or BSB\nBank"}
              className="w-full rounded-lg border border-line bg-surface px-3 py-2 text-[14px] outline-none focus:border-[#5B47E0]" /></div>
          <div className="flex flex-wrap items-center gap-2 sm:col-span-2"><Button variant="primary" disabled={busy}>Save billing</Button></div>
        </form>

        <div className="flex min-w-0 flex-col gap-4">
          <div>
            <p className="mb-1 text-[13px] font-medium">Their payment page (also in the banner and the sign-in message)</p>
            <button type="button" onClick={copy} className="flex w-full items-center gap-2 rounded-lg bg-surface-2 px-3 py-2 text-left font-mono text-[12.5px] text-ink-2 hover:text-ink">
              <span className="min-w-0 flex-1 truncate">{payUrl}</span><Copy size={14} className="shrink-0" />
            </button>
          </div>
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-xl border border-line px-2 py-2"><p className="text-[12px] text-ink-2">Status</p><p className="text-[14px] font-semibold">{PAY[data.row.payment]}</p></div>
            <div className="rounded-xl border border-line px-2 py-2"><p className="text-[12px] text-ink-2">Paying</p><p className="text-[14px] font-semibold">{label(t.billingFrequency)}</p></div>
            <div className="rounded-xl border border-line px-2 py-2"><p className="text-[12px] text-ink-2">Paid so far</p><p className="text-[14px] font-semibold">{t.billingCurrency} {data.row.billing.totalPaid.toLocaleString("en-IN", { maximumFractionDigits: 2 })}</p></div>
          </div>
          <ul className="divide-y divide-line rounded-xl border border-line text-[13.5px]">
            {data.payments.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-x-3 gap-y-0.5 px-3 py-2">
                <span className="font-semibold tnum">{p.currency} {Number(p.amount).toLocaleString("en-IN", { maximumFractionDigits: 2 })}</span>
                <span className="text-ink-2">{label(p.frequency)} · {p.method}</span>
                <span className={"ml-auto rounded-full px-2 py-0.5 text-[11.5px] font-semibold " + (p.status === "paid" ? "bg-emerald-500/10 text-emerald-700" : "bg-amber-500/15 text-amber-700")}>{p.status === "paid" ? "Paid" : "Waiting"}</span>
                <span className="basis-full text-[12.5px] text-ink-3">
                  {p.paidAt ? "Paid " + fmtDay(p.paidAt) : "Started " + fmtDay(p.createdAt)}{p.periodTo ? " · covers until " + fmtDay(p.periodTo) : ""}{p.reference ? " · ref " + p.reference : ""}{p.recordedBy ? " · by " + p.recordedBy : ""}
                  {p.status === "paid" && p.nexoraStatus === "sent" ? " · in Nexora" + (p.nexoraRef ? " as " + p.nexoraRef : "") : ""}
                  {p.status === "paid" && p.nexoraStatus === "failed" ? " · not in Nexora yet (" + (p.nexoraError || "will retry") + ")" : ""}
                </span>
              </li>
            ))}
            {!data.payments.length && <li className="px-3 py-6 text-center text-ink-2">No payments yet.</li>}
          </ul>
        </div>
      </div>
      {recording && <RecordModal open onClose={() => setRecording(false)} id={t.id} defaultFreq={t.billingFrequency} priceOf={priceOf} oneTimeDue={!t.oneTimePaid && Number(t.oneTimeCost ?? 0) > 0 ? Number(t.oneTimeCost) : 0} onDone={(until) => { setRecording(false); toast(until ? "Payment recorded. Valid until " + until : "Payment recorded"); router.refresh(); }} />}
    </Panel>
  );
}

function RecordModal({ open, onClose, id, defaultFreq, priceOf, oneTimeDue, onDone }: { open: boolean; onClose: () => void; id: number; defaultFreq: string; priceOf: (k: string) => string; oneTimeDue: number; onDone: (until: string | null) => void }) {
  const [r, setR] = useState({ frequency: defaultFreq, customUntil: "", amount: priceOf(defaultFreq), includesOneTime: false, method: "bank", reference: "", paidOn: new Date().toISOString().slice(0, 10), note: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const submit = async () => {
    setBusy(true); setError("");
    try { const out = await api<{ validUntil: string | null }>("/api/platform/licences/" + id + "/payments", { method: "POST", json: r }); onDone(out.validUntil); }
    catch (e) { setError((e as Error).message); }
    setBusy(false);
  };
  return (
    <Modal open={open} onClose={onClose} title="Record a payment received" width={460}
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" disabled={busy || r.amount === "" || (r.frequency === "custom" && !r.customUntil)} onClick={submit}>{busy ? "Saving…" : "Mark paid and renew"}</Button></>}>
      <form className="grid gap-3 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); submit(); }}>
        <p className="text-sm text-ink-2 sm:col-span-2">Use this when they paid by bank transfer, cash or UPI. The workspace starts again and the valid-until date moves forward by the period you pick, or to the date you pick for custom dates. The payment is also saved in Nexora.</p>
        <div><Label>Period paid for</Label>
          <Select value={r.frequency} onChange={(e) => setR({ ...r, frequency: e.target.value, amount: priceOf(e.target.value) || r.amount })}>{FREQ.map((x) => <option key={x.key} value={x.key}>{x.label}</option>)}<option value="custom">Custom dates</option></Select></div>
        {r.frequency === "custom" && <div className="sm:col-span-2"><Label hint="The licence end date moves to this date">Paid until</Label><Input type="date" value={r.customUntil} onChange={(e) => setR({ ...r, customUntil: e.target.value })} /></div>}
        <div><Label>Amount received</Label><Input type="number" min={0} step="0.01" value={r.amount} onChange={(e) => setR({ ...r, amount: e.target.value })} /></div>
        {oneTimeDue > 0 && (
          <label className="flex items-center gap-2 text-[13.5px] sm:col-span-2">
            <input type="checkbox" checked={r.includesOneTime} onChange={(e) => { const on = e.target.checked; const base = Number(priceOf(r.frequency) || 0); setR({ ...r, includesOneTime: on, amount: base ? String(base + (on ? oneTimeDue : 0)) : r.amount }); }} />
            This payment includes the one-time cost ({oneTimeDue.toLocaleString("en-IN", { maximumFractionDigits: 2 })})
          </label>
        )}
        <div><Label>How</Label><Select value={r.method} onChange={(e) => setR({ ...r, method: e.target.value })}>{METHODS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></div>
        <div><Label>Received on</Label><Input type="date" value={r.paidOn} onChange={(e) => setR({ ...r, paidOn: e.target.value })} /></div>
        <div className="sm:col-span-2"><Label hint="Bank reference, UTR…">Reference</Label><Input value={r.reference} onChange={(e) => setR({ ...r, reference: e.target.value })} /></div>
        {error && <p className="text-sm text-danger sm:col-span-2">{error}</p>}
        <button hidden />
      </form>
    </Modal>
  );
}
