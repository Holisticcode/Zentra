"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ArrowLeft, Copy, Download, KeyRound, LifeBuoy, PauseCircle, PlayCircle, Plus } from "lucide-react";
import { Button, Input, Label, Modal, Select, api, cx, useToast } from "@/components/ui";
import { OneTimeSecret } from "@/components/OneTimeSecret";
import type { getLicence } from "@/lib/platform";
import { PLANS } from "../../LicencesView";
import { Panel, StatusBadge, ago, fmtDay, validity } from "../../../kit";

type Data = NonNullable<Awaited<ReturnType<typeof getLicence>>>;
type Secret = { title: string; who: string; email: string | null; password: string };

function addMonths(iso: string, m: number) {
  const base = new Date(Math.max(Date.parse(iso + "T00:00:00Z"), Date.now()));
  base.setUTCMonth(base.getUTCMonth() + m);
  return base.toISOString().slice(0, 10);
}

export function LicenceDetail({ data, countries, hooks }: { data: Data; countries: string[]; hooks: { meta: string; google: string } }) {
  const { tenant: t, row, people, audit } = data;
  const router = useRouter();
  const toast = useToast();
  const [f, setF] = useState({ name: t.name, country: t.country, plan: t.plan, maxUsers: t.maxUsers, validUntil: t.validUntil, notes: t.notes ?? "" });
  const [busy, setBusy] = useState(false);
  const [secret, setSecret] = useState<Secret | null>(null);
  const [addOwner, setAddOwner] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const dirty = JSON.stringify(f) !== JSON.stringify({ name: t.name, country: t.country, plan: t.plan, maxUsers: t.maxUsers, validUntil: t.validUntil, notes: t.notes ?? "" });

  const patch = async (body: Record<string, unknown>, msg: string) => {
    setBusy(true);
    try { await api(`/api/platform/licences/${t.id}`, { method: "PATCH", json: body }); toast(msg); router.refresh(); }
    catch (e) { toast((e as Error).message, "error"); }
    setBusy(false);
  };
  const extend = (m: number) => setF((x) => ({ ...x, validUntil: addMonths(x.validUntil, m) }));
  const reset = async (p: Data["people"][number]) => {
    if (!confirm(`Make a new password for ${p.name}? Their current password stops working for every company they sign in to, and they're signed out.`)) return;
    try {
      const r = await api<{ password: string }>(`/api/platform/licences/${t.id}/people/${p.id}`, { method: "POST" });
      setSecret({ title: `New password for ${p.name}`, who: p.name, email: p.email, password: r.password }); router.refresh();
    } catch (e) { toast((e as Error).message, "error"); }
  };
  const support = async () => {
    try { await api(`/api/platform/licences/${t.id}/support`, { method: "POST" }); window.location.href = "/home"; }
    catch (e) { toast((e as Error).message, "error"); }
  };
  const copy = (v: string, what: string) => { navigator.clipboard?.writeText(v); toast(`${what} copied`); };
  const logins = people.filter((p) => p.canLogin);

  return (
    <div className="flex flex-col gap-6">
      <Link href="/platform" className="inline-flex w-fit items-center gap-1.5 text-sm text-ink-2 hover:text-ink"><ArrowLeft size={15} /> All licences</Link>

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-[30px] font-semibold tracking-tight">{t.name}</h1>
            <StatusBadge status={row.status} />
          </div>
          <button onClick={() => copy(t.licenceKey, "Licence key")} className="mt-1 inline-flex items-center gap-2 font-mono text-[15px] tracking-wide text-ink-2 hover:text-ink">
            {t.licenceKey} <Copy size={14} />
          </button>
          <p className="mt-1 text-sm text-ink-2">
            {t.country} · {t.plan} · created {fmtDay(t.createdAt)} · {row.status === "suspended" ? "suspended" : `${validity(row.daysLeft).toLowerCase()} (${fmtDay(t.validUntil)})`}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button icon={<Download size={15} />} onClick={() => (window.location.href = `/api/platform/licences/${t.id}/export`)}>Export data</Button>
          <Button variant="primary" icon={<LifeBuoy size={15} />} onClick={support}>Open workspace as support</Button>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-4">
        {[
          ["Logins", `${row.users} / ${t.maxUsers}`],
          ["Team members", String(row.members)],
          ["Leads", row.leads.toLocaleString("en-AU")],
          ["New leads, 30 days", `+${row.leads30}`],
        ].map(([k, v]) => (
          <div key={k} className="rounded-2xl border border-line bg-surface px-4 py-3">
            <p className="text-[13px] text-ink-2">{k}</p>
            <p className="text-[22px] font-semibold tnum">{v}</p>
          </div>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
        <Panel title="Licence" sub="Plan, user limit and how long it runs.">
          <form className="grid gap-4 p-5 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); patch(f, "Licence saved"); }}>
            <div className="sm:col-span-2"><Label>Company name</Label><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></div>
            <div><Label>Country</Label><Select value={f.country} onChange={(e) => setF({ ...f, country: e.target.value })}>{countries.map((c) => <option key={c}>{c}</option>)}</Select></div>
            <div><Label>Plan</Label>
              <Select value={f.plan} onChange={(e) => setF({ ...f, plan: e.target.value, maxUsers: e.target.value === "Custom" ? f.maxUsers : PLANS[e.target.value] ?? f.maxUsers })}>
                {Array.from(new Set([...Object.keys(PLANS), f.plan])).map((p) => <option key={p}>{p}</option>)}
              </Select></div>
            <div><Label hint={`${row.users} in use`}>Users allowed</Label><Input type="number" min={1} value={f.maxUsers} onChange={(e) => setF({ ...f, maxUsers: Number(e.target.value) })} /></div>
            <div><Label>Valid until</Label><Input type="date" value={f.validUntil} onChange={(e) => setF({ ...f, validUntil: e.target.value })} />
              <div className="mt-1.5 flex gap-1.5 text-xs">
                {[[1, "+1 month"], [6, "+6 months"], [12, "+1 year"]].map(([m, l]) => (
                  <button type="button" key={m} onClick={() => extend(m as number)} className="rounded-full bg-surface-2 px-2.5 py-1 text-ink-2 hover:text-ink">{l}</button>
                ))}
              </div></div>
            <div className="sm:col-span-2"><Label hint="Only platform admins see this">Notes</Label><Input value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></div>
            <div className="flex flex-wrap items-center gap-2 sm:col-span-2">
              <Button variant="primary" disabled={!dirty || busy}>Save licence</Button>
              {dirty && <Button type="button" variant="ghost" onClick={() => setF({ name: t.name, country: t.country, plan: t.plan, maxUsers: t.maxUsers, validUntil: t.validUntil, notes: t.notes ?? "" })}>Undo changes</Button>}
              <span className="ml-auto" />
              {t.status === "suspended" ? (
                <Button type="button" icon={<PlayCircle size={15} />} onClick={() => patch({ status: "active" }, "Licence re-activated")}>Re-activate</Button>
              ) : (
                <Button type="button" icon={<PauseCircle size={15} />} onClick={() => confirm(`Suspend ${t.name}? Their team is signed out and can't sign in until you re-activate. Leads from Meta and Google keep arriving.`) && patch({ status: "suspended" }, "Licence suspended")}>Suspend</Button>
              )}
            </div>
          </form>
        </Panel>

        <Panel title="People" sub={`${logins.length} of ${t.maxUsers} logins in use. Company admins manage their own team in Settings.`}
          actions={<Button size="sm" icon={<Plus size={14} />} onClick={() => setAddOwner(true)}>Add owner login</Button>}>
          <ul id="people" className="divide-y divide-line">
            {people.map((p) => (
              <li key={p.id} className="flex items-center gap-3 px-5 py-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[15px] font-medium">{p.name} <span className="ml-1 text-xs font-normal capitalize text-ink-3">{p.role}</span></p>
                  <p className="truncate text-[13px] text-ink-2">
                    {p.email || "No email"} · {!p.canLogin ? "lead owner only, no sign-in" : p.lastLoginAt ? `last signed in ${ago(p.lastLoginAt).toLowerCase()}` : "hasn't signed in yet"}
                  </p>
                </div>
                {p.canLogin && (
                  <Button variant="ghost" size="sm" icon={<KeyRound size={14} />} onClick={() => reset(p)}>New password</Button>
                )}
              </li>
            ))}
            {!people.length && <li className="px-5 py-8 text-center text-sm text-ink-2">No one yet. Add an owner login so the company can sign in.</li>}
          </ul>
        </Panel>
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
        <Panel title="Activity" sub="Changes made from the platform console.">
          <ul className="divide-y divide-line">
            {audit.map((a) => (
              <li key={a.id} className="px-5 py-3">
                <p className="text-[14px]"><span className="font-medium">{a.action}</span> <span className="text-ink-2">by {a.actor}</span></p>
                <p className="text-[13px] text-ink-3">{new Date(a.at).toLocaleString("en-AU", { dateStyle: "medium", timeStyle: "short" })}{a.detail ? ` · ${a.detail}` : ""}</p>
              </li>
            ))}
            {!audit.length && <li className="px-5 py-8 text-center text-sm text-ink-2">Nothing yet.</li>}
          </ul>
        </Panel>
        <div className="flex min-w-0 flex-col gap-6">
          <Panel title="Lead webhooks" sub="This company's own addresses. Their admins also see these in Settings → Meta & Google.">
            <div className="flex flex-col gap-3 p-5">
              {([["Meta", hooks.meta], ["Google", hooks.google]] as const).map(([k, v]) => (
                <div key={k}>
                  <p className="mb-1 text-[13px] font-medium">{k}</p>
                  <button onClick={() => copy(v, `${k} webhook`)} className="flex w-full items-center gap-2 rounded-lg bg-surface-2 px-3 py-2 text-left font-mono text-[12.5px] text-ink-2 hover:text-ink">
                    <span className="min-w-0 flex-1 truncate">{v}</span><Copy size={14} className="shrink-0" />
                  </button>
                </div>
              ))}
            </div>
          </Panel>
          <Panel title="Delete licence" className="border-rose-300/60">
            <div className="flex flex-wrap items-center gap-3 p-5">
              <p className="min-w-0 flex-1 text-sm text-ink-2">Removes {t.name} and every lead, note, email and login in it. This can&apos;t be undone — export the data first.</p>
              <Button className="!border-rose-300 !text-rose-600" onClick={() => setDeleting(true)}>Delete…</Button>
            </div>
          </Panel>
        </div>
      </div>

      <AddOwnerModal open={addOwner} onClose={() => setAddOwner(false)} tenantId={t.id}
        onDone={(r) => {
          setAddOwner(false); router.refresh();
          if (r.password) setSecret({ title: "Owner login added", who: r.name, email: r.email, password: r.password });
          else alert(`${r.email} already signs in to Zentra. They're now an owner here too and keep their current password.`);
        }} />
      <DeleteModal open={deleting} onClose={() => setDeleting(false)} name={t.name} id={t.id} />
      {secret && <OneTimeSecret open onClose={() => setSecret(null)} title={secret.title} who={secret.who} email={secret.email} password={secret.password} signInUrl={`${window.location.origin}/login`} />}
    </div>
  );
}

function AddOwnerModal({ open, onClose, onDone, tenantId }: { open: boolean; onClose: () => void; tenantId: number; onDone: (r: { name: string; email: string; password: string | null }) => void }) {
  const [name, setName] = useState(""); const [email, setEmail] = useState(""); const [error, setError] = useState(""); const [busy, setBusy] = useState(false);
  const submit = async () => {
    setBusy(true); setError("");
    try { const r = await api<{ password: string | null; email: string }>(`/api/platform/licences/${tenantId}/people`, { method: "POST", json: { name, email } }); onDone({ name, email: r.email, password: r.password }); setName(""); setEmail(""); }
    catch (e) { setError((e as Error).message); }
    setBusy(false);
  };
  return (
    <Modal open={open} onClose={onClose} title="Add owner login" width={440}
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" disabled={busy || !name.trim() || !email.trim()} onClick={submit}>Add owner</Button></>}>
      <form className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); submit(); }}>
        <p className="text-sm text-ink-2">Owners can manage everything in the company&apos;s workspace, including its team and other owners.</p>
        <div><Label>Name</Label><Input autoFocus value={name} onChange={(e) => setName(e.target.value)} /></div>
        <div><Label>Sign-in email</Label><Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} /></div>
        {error && <p className="text-sm text-danger">{error}</p>}
        <button hidden />
      </form>
    </Modal>
  );
}

function DeleteModal({ open, onClose, name, id }: { open: boolean; onClose: () => void; name: string; id: number }) {
  const [typed, setTyped] = useState(""); const [error, setError] = useState(""); const router = useRouter();
  const del = async () => {
    try { await api(`/api/platform/licences/${id}`, { method: "DELETE", json: { confirm: typed } }); router.push("/platform"); router.refresh(); }
    catch (e) { setError((e as Error).message); }
  };
  return (
    <Modal open={open} onClose={onClose} title={`Delete ${name}?`} width={440}
      footer={<><Button onClick={onClose}>Keep it</Button><Button className={cx("!bg-rose-600 !text-white", typed !== name && "opacity-50")} disabled={typed !== name} onClick={del}>Delete everything</Button></>}>
      <p className="text-sm text-ink-2">Every lead, note, email, login and setting for this company is removed. Type <strong className="text-ink">{name}</strong> to confirm.</p>
      <Input className="mt-3" value={typed} onChange={(e) => setTyped(e.target.value)} aria-label="Company name" />
      {error && <p className="mt-2 text-sm text-danger">{error}</p>}
    </Modal>
  );
}
