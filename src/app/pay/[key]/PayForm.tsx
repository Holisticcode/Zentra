"use client";
import { useState } from "react";

type Option = { key: string; label: string; months: number; price: number };

/** Pick how often to pay, enter a mobile number, and go to Razorpay's payment page. */
export function PayForm({ publicId, currency, options, online, defaultKey, oneTime, oneTimeLabel }: { publicId: string; currency: string; options: Option[]; online: boolean; defaultKey: string; oneTime: number; oneTimeLabel: string }) {
  // With no recurring price set but a one-time cost, the one-time cost can be paid on its own.
  const opts: Option[] = options.length ? options : oneTime > 0 ? [{ key: "one_time", label: oneTimeLabel, months: 0, price: 0 }] : [];
  const [freq, setFreq] = useState(opts.some((o) => o.key === defaultKey) ? defaultKey : opts[0]?.key ?? "");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const money = (n: number) => currency + " " + n.toLocaleString("en-IN", { maximumFractionDigits: 2 });

  if (!opts.length || !online) {
    return (
      <p className="rounded-2xl border border-line bg-surface p-5 text-[14.5px] text-ink-2">
        {online ? "Your provider hasn't set a price yet. Ask them, or pay by bank transfer below." : "Online payment isn't switched on yet. Please pay by bank transfer below."}
        {oneTime > 0 && <span className="mt-2 block font-semibold text-ink">{oneTimeLabel}: {money(oneTime)}</span>}
      </p>
    );
  }

  const pay = async () => {
    setBusy(true);
    setError("");
    try {
      const r = await fetch("/api/pay/" + publicId, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ frequency: freq, name, email, phone }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j.url) throw new Error(j.error || "Couldn't start the payment. Try again.");
      window.location.href = j.url;
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  const input = "h-11 w-full rounded-lg border border-line bg-surface px-3 text-[15px] outline-none focus:border-brand focus:ring-3 focus:ring-brand/15";
  return (
    <form className="flex flex-col gap-4 rounded-2xl border border-line bg-surface p-5" onSubmit={(e) => { e.preventDefault(); pay(); }}>
      <div>
        {oneTime > 0 && options.length > 0 && <p className="mb-3 rounded-xl bg-surface-2 px-4 py-3 text-[14px]"><span className="font-semibold">{oneTimeLabel}: {money(oneTime)}</span> (one time only). It is added to your first payment below.</p>}
        <p className="mb-2 text-[13px] font-semibold text-ink-2">{options.length ? "How often do you want to pay?" : "Amount to pay"}</p>
        <div className="flex flex-col gap-2">
          {opts.map((o) => (
            <label key={o.key} className={"flex cursor-pointer items-center gap-3 rounded-xl border px-4 py-3 " + (freq === o.key ? "border-brand bg-brand-softer" : "border-line")}>
              <input type="radio" name="freq" checked={freq === o.key} onChange={() => setFreq(o.key)} />
              <span className="flex-1 text-[15px] font-medium">{o.label}</span>
              <span className="text-[15px] font-semibold">{money(o.price + oneTime)}</span>
            </label>
          ))}
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-[13px] font-medium">Your name<input className={input} value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" /></label>
        <label className="block text-[13px] font-medium">Mobile number (optional)<input className={input} value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" autoComplete="tel" /></label>
        <label className="block text-[13px] font-medium sm:col-span-2">Email for the receipt (optional)<input className={input} type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" /></label>
      </div>
      {error && <p className="text-[14px] text-danger">{error}</p>}
      <button disabled={busy || !freq} className="h-12 rounded-xl bg-brand px-5 text-[15px] font-semibold text-white disabled:opacity-50">
        {busy ? "Opening payment page…" : "Pay now"}
      </button>
    </form>
  );
}
