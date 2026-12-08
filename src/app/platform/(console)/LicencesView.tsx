"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { Plus, Search } from "lucide-react";
import { Button, Input, Label, Modal, Select, api, cx } from "@/components/ui";
import { OneTimeSecret } from "@/components/OneTimeSecret";
import type { LicenceRow } from "@/lib/platform";
import { PageTitle, PillButton, STATUS, StatCard, ago, fmtDay, validity, type StatusKey } from "../kit";
import { LicenceIcons, PLANS, PasswordCell, pauseText } from "./LicenceActions";

export { PLANS };

const PAY = {
  ok: { label: "Up to date", cls: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400" },
  due: { label: "Due soon", cls: "bg-amber-500/15 text-amber-700 dark:text-amber-400" },
  overdue: { label: "Overdue", cls: "bg-rose-500/10 text-rose-700 dark:text-rose-400" },
  blocked: { label: "Stopped, unpaid", cls: "bg-rose-600 text-white" },
} as const;
const FREQ_LABEL: Record<string, string> = { monthly: "Monthly", quarterly: "Quarterly", yearly: "Yearly", five_year: "Every 5 years" };
const money = (n: number, cur: string) => cur + " " + n.toLocaleString("en-IN", { maximumFractionDigits: 2 });

type Filter = "all" | StatusKey;
type Secret = { title: string; who: string; email: string | null; password: string };

export function LicencesView({ rows, countries, defaultUntil, today }: { rows: LicenceRow[]; countries: string[]; defaultUntil: string; today: string }) {
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
const [pay, setPay] = useState("all");
  const [creating, setCreating] = useState(false);
  const [secret, setSecret] = useState<Secret | null>(null);
  const router = useRouter();

  const stats = useMemo(() => {
    const live = rows.filter((r) => r.status === "active" || r.status === "expiring");
    return {
      total: rows.length, live: live.length,
      expiring: rows.filter((r) => r.status === "expiring").length,
      blocked: rows.filter((r) => r.status === "expired" || r.status === "suspended").length,
      users: rows.reduce((a, r) => a + r.users, 0),
      seats: rows.reduce((a, r) => a + r.maxUsers, 0),
      leads: rows.reduce((a, r) => a + r.leads, 0),
      leads30: rows.reduce((a, r) => a + r.leads30, 0),
    };
  }, [rows]);

  const shown = rows.filter((r) => {
    if (filter !== "all" && r.status !== filter) return false;
if (pay !== "all" && r.payment !== pay) return false;
    const s = q.trim().toLowerCase();
    return !s || [r.name, r.licenceKey, r.owner?.email, r.owner?.name, r.country, r.plan].some((v) => v?.toLowerCase().includes(s));
  });
  const toggle = (f: Filter) => setFilter((cur) => (cur === f ? "all" : f));


  return (
    <div className="flex flex-col gap-7">
      <PageTitle title="Licences" sub="Every company on Zentra, its plan, users and validity."
        action={<PillButton onClick={() => setCreating(true)}><Plus size={18} strokeWidth={2.5} /> New licence</PillButton>} />

      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-5 [&>*:last-child]:col-span-2 lg:[&>*:last-child]:col-span-1">
        <StatCard tone="violet" label="Licences" value={stats.total} sub={`${stats.live} live · ${stats.blocked} blocked`} onClick={() => setFilter("all")} />
        <StatCard tone="green" label="Active licences" value={stats.live} sub="Signing in normally" onClick={() => toggle("active")} active={filter === "active"} />
        <StatCard tone="orange" label="Expiring in 30 days" value={stats.expiring} sub={stats.expiring ? "Renew these soon" : "Nothing to renew"} onClick={() => toggle("expiring")} active={filter === "expiring"} />
        <StatCard tone="blue" label="Users" value={stats.users} sub={`Of ${stats.seats} logins licensed`} />
        <StatCard tone="magenta" label="Leads" value={stats.leads.toLocaleString("en-AU")} sub={`+${stats.leads30.toLocaleString("en-AU")} in the last 30 days`} />
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <label className="relative w-full sm:w-[340px]">
          <Search size={17} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-ink-3" />
          <span className="sr-only">Search licences</span>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search company, key or owner email"
            className="h-12 w-full rounded-full border border-line bg-surface pl-11 pr-4 text-[15px] outline-none focus:border-[#5B47E0] focus:ring-3 focus:ring-[#5B47E0]/15" />
        </label>
        <select aria-label="Status" value={filter} onChange={(e) => setFilter(e.target.value as Filter)}
          className="h-12 rounded-full border border-line bg-surface px-5 text-[15px] outline-none focus:border-[#5B47E0]">
          <option value="all">All statuses</option>
          <option value="active">Active</option>
          <option value="expiring">Expiring in 30 days</option>
          <option value="expired">Expired</option>
          <option value="suspended">Paused</option>
        </select>
        <select aria-label="Payment" value={pay} onChange={(e) => setPay(e.target.value)}
className="h-12 rounded-full border border-line bg-surface px-5 text-[15px] outline-none focus:border-[#5B47E0]">
<option value="all">All payments</option>
<option value="ok">Up to date</option>
<option value="due">Due soon (yellow)</option>
<option value="overdue">Overdue (red)</option>
<option value="blocked">Stopped, unpaid</option>
</select>
{(q || filter !== "all" || pay !== "all") && <span className="text-sm text-ink-2">{shown.length} of {rows.length}</span>}
      </div>

      <div className="overflow-hidden rounded-[26px] border border-line bg-surface shadow-[0_1px_2px_rgb(23_32_51/0.04)]">
        <div className="relative overflow-x-auto">
          <table className="w-full min-w-[1480px] text-left">
            <thead>
              <tr className="bg-[#EEF3F6] text-[13px] font-semibold uppercase tracking-[0.06em] text-[#4A6A7C] dark:bg-surface-2 dark:text-ink-2">
                <th className="py-4 pl-6 pr-3">Licence</th>
                <th className="px-3">Owner login</th>
                <th className="px-3">Password</th>
                <th className="px-3">Last login</th>
                <th className="px-3">Users</th>
                <th className="px-3">Leads</th>
                <th className="px-3">Valid until</th>
<th className="px-3">Payment</th>
                <th className="sticky right-0 bg-[#EEF3F6] py-4 pl-3 pr-6 dark:bg-surface-2"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {shown.map((r) => (
                <tr key={r.id} className="group/row align-middle text-[15px] hover:bg-surface-2/60">
                  <td className="py-5 pl-6 pr-3">
                    <Link href={`/platform/licences/${r.id}`} className="group block">
                      <span className="flex items-center gap-2.5">
                        <span className={cx("size-2.5 shrink-0 rounded-full", STATUS[r.status].dot)} title={STATUS[r.status].label} />
                        <span className="font-semibold group-hover:underline">{r.name}</span>
                      </span>
                      <span className="ml-5 block whitespace-nowrap font-mono text-[13.5px] tracking-wide text-ink-2">{r.licenceKey}</span>
                      <span className="ml-5 block text-[14px] text-ink-2">{r.country} · {r.plan}</span>
                    </Link>
                  </td>
                  <td className="px-3">
                    {r.owner ? (<><span className="block max-w-[260px] truncate" title={r.owner.email}>{r.owner.email}</span><span className="block text-[14px] text-ink-2">{r.owner.name}</span></>)
                      : <Link href={`/platform/licences/${r.id}#people`} className="text-[14px] font-medium text-[#5B47E0] hover:underline">Add owner login</Link>}
                  </td>
                  <td className="px-3">
                    {r.owner ? <PasswordCell tenantId={r.id} person={r.owner} /> : <span className="font-mono text-[13px] text-ink-3">not set</span>}
                  </td>
                  <td className="whitespace-nowrap px-3">
                    <span className="block">{ago(r.lastLogin?.at)}</span>
                    {r.lastLogin && <span className="block max-w-[190px] truncate text-[14px] text-ink-2" title={`${r.lastLogin.name} · ${r.active30} active in the last 30 days`}>{r.lastLogin.name} · {r.active30} active in 30 d</span>}
                  </td>
                  <td className="whitespace-nowrap px-3 tnum"><span className={cx(r.users >= r.maxUsers && "font-semibold text-amber-600")}>{r.users} / {r.maxUsers}</span></td>
                  <td className="whitespace-nowrap px-3 tnum">
                    <span className="block">{r.leads.toLocaleString("en-AU")}</span>
                    <span className="block text-[14px] text-ink-2">+{r.leads30} in 30 d</span>
                  </td>
                  <td className="px-3">
                    <span className="block whitespace-nowrap">{fmtDay(r.validUntil)}</span>
                    <span className={cx("block text-[14px]", r.status === "active" ? "text-ink-2" : STATUS[r.status].text)}>
                      {r.status === "suspended" ? pauseText(r) : validity(r.daysLeft)}
                    </span>
                    {r.pauseScheduled && <span className="block text-[13px] font-medium text-amber-700 dark:text-amber-400">{pauseText(r)}</span>}
                  </td>
                  <td className="px-3">
<span className={cx("inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold", PAY[r.payment].cls)}>{PAY[r.payment].label}</span>
<span className="block text-[14px] text-ink-2">{FREQ_LABEL[r.billing.frequency] ?? r.billing.frequency}</span>
<span className="block text-[13px] text-ink-3">{r.billing.lastPaid ? "Paid " + money(r.billing.lastPaid.amount, r.billing.lastPaid.currency) + " on " + fmtDay(r.billing.lastPaid.at) : "No payment recorded"}</span>
</td>
<td className="sticky right-0 bg-surface py-5 pl-3 pr-6 shadow-[-12px_0_12px_-12px_rgb(23_32_51/0.18)] group-hover/row:bg-surface-2">
                    <div className="flex items-center justify-end gap-0.5">
                      <Link href={`/platform/licences/${r.id}`} className="mr-1 rounded-full bg-[#3E6A8A] px-4 py-2 text-[14px] font-semibold text-white hover:bg-[#335b77]">Open</Link>
                      <LicenceIcons row={r} countries={countries} today={today} />
                    </div>
                  </td>
                </tr>
              ))}
              {!shown.length && (
                <tr><td colSpan={9} className="px-6 py-14 text-center text-ink-2">
                  {rows.length ? "No licences match. Clear the search or status filter." : "No companies yet. Create the first licence to give a company its own Zentra workspace."}
                </td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <NewLicenceModal open={creating} onClose={() => setCreating(false)} countries={countries} defaultUntil={defaultUntil}
        onCreated={(r, name, ownerName) => {
          setCreating(false); router.refresh();
          if (r.password) setSecret({ title: `${name} is ready`, who: ownerName, email: r.ownerEmail, password: r.password });
          else alert(`${name} is ready. ${r.ownerEmail} already signs in to Zentra, so they use their current password and can switch to ${name} from the company menu.`);
        }} />
      {secret && <OneTimeSecret open onClose={() => setSecret(null)} title={secret.title} who={secret.who} email={secret.email} password={secret.password} signInUrl={`${window.location.origin}/login`} note="You can see it again any time with the eye button in the Password column." />}
    </div>
  );
}

const plusMonths = (iso: string, m: number) => { const d = new Date(); d.setMonth(d.getMonth() + m); return d.toISOString().slice(0, 10) || iso; };

function NewLicenceModal({ open, onClose, onCreated, countries, defaultUntil }: {
  open: boolean; onClose: () => void; countries: string[]; defaultUntil: string;
  onCreated: (r: { password: string | null; ownerEmail: string }, name: string, ownerName: string) => void;
}) {
  const blank = { name: "", country: "Australia", plan: "Starter", maxUsers: 5, validUntil: defaultUntil, ownerName: "", ownerEmail: "", ownerPassword: "", notes: "" };
  const [f, setF] = useState(blank);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = (k: keyof typeof blank, v: string | number) => setF((x) => ({ ...x, [k]: v }));
  const submit = async () => {
    setBusy(true); setError("");
    try {
      const r = await api<{ password: string | null; ownerEmail: string }>("/api/platform/licences", { method: "POST", json: f });
      onCreated(r, f.name, f.ownerName); setF(blank);
    } catch (e) { setError((e as Error).message); }
    setBusy(false);
  };
  return (
    <Modal open={open} onClose={onClose} title="New licence" width={560}
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" disabled={busy || !f.name.trim() || !f.ownerEmail.trim() || !f.ownerName.trim()} onClick={submit}>{busy ? "Creating…" : "Create licence"}</Button></>}>
      <form className="grid gap-4 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); submit(); }}>
        <div className="sm:col-span-2"><Label>Company name</Label><Input autoFocus value={f.name} onChange={(e) => set("name", e.target.value)} placeholder="e.g. Shraddha Window Fashion" /></div>
        <div><Label hint="Sets time zone and currency">Country</Label>
          <Select value={f.country} onChange={(e) => set("country", e.target.value)}>{countries.map((c) => <option key={c}>{c}</option>)}</Select></div>
        <div><Label>Plan</Label>
          <Select value={f.plan} onChange={(e) => { set("plan", e.target.value); if (e.target.value !== "Custom") set("maxUsers", PLANS[e.target.value]); }}>
            {Object.keys(PLANS).map((p) => <option key={p}>{p}</option>)}
          </Select></div>
        <div><Label hint="People who can sign in">Users allowed</Label><Input type="number" min={1} max={1000} value={f.maxUsers} onChange={(e) => set("maxUsers", Number(e.target.value))} /></div>
        <div><Label>Valid until</Label><Input type="date" value={f.validUntil} onChange={(e) => set("validUntil", e.target.value)} />
          <div className="mt-1.5 flex gap-1.5 text-xs">
            {[[1, "1 month"], [6, "6 months"], [12, "1 year"]].map(([m, l]) => (
              <button type="button" key={m} onClick={() => set("validUntil", plusMonths(f.validUntil, m as number))} className="rounded-full bg-surface-2 px-2.5 py-1 text-ink-2 hover:text-ink">{l}</button>
            ))}
          </div></div>
        <div className="sm:col-span-2 mt-1 border-t border-line pt-4 text-[13px] font-semibold">Company owner — their first login</div>
        <div><Label>Owner name</Label><Input value={f.ownerName} onChange={(e) => set("ownerName", e.target.value)} /></div>
        <div><Label>Owner sign-in email</Label><Input type="email" value={f.ownerEmail} onChange={(e) => set("ownerEmail", e.target.value)} /></div>
        <div className="sm:col-span-2"><Label hint="Leave empty and Zentra makes one">Starting password</Label>
          <Input value={f.ownerPassword} onChange={(e) => set("ownerPassword", e.target.value)} placeholder="e.g. Welcome 123" autoComplete="off" spellCheck={false} className="font-mono" />
          <p className="mt-1 text-xs text-ink-3">At least 6 characters. If this email already signs in to Zentra, they keep their current password.</p></div>
        <div className="sm:col-span-2"><Label hint="Only platform admins see this">Notes</Label><Input value={f.notes} onChange={(e) => set("notes", e.target.value)} placeholder="Billing contact, invoice number…" /></div>
        {error && <p className="text-sm text-danger sm:col-span-2">{error}</p>}
        <button hidden />
      </form>
    </Modal>
  );
}
