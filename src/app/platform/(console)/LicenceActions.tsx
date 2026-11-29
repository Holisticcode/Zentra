"use client";
// Licence actions shared by the licences list and a licence's own page:
// show / set a person's password, edit, pause or resume, delete.
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Check, Copy, Eye, EyeOff, KeyRound, Pause, Pencil, Play, Trash2 } from "lucide-react";
import { Button, Input, Label, Modal, Select, api, cx, useToast } from "@/components/ui";
import { OneTimeSecret } from "@/components/OneTimeSecret";
import type { LicenceRow } from "@/lib/platform";
import { fmtDay } from "../kit";

export const PLANS: Record<string, number> = { Starter: 5, Growth: 15, Pro: 40, Custom: 10 };
export type Person = { id: string; name: string; email: string | null; viewable: boolean };

function plus(iso: string, days = 0, months = 0) {
  const d = new Date(iso + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + days); d.setUTCMonth(d.getUTCMonth() + months);
  return d.toISOString().slice(0, 10);
}

const iconBtn = "grid size-9 place-items-center rounded-full text-ink-2 transition-colors hover:bg-surface-2 hover:text-ink disabled:opacity-40";

// ------------------------------------------------------------------ password

/** Dots, an eye to show the current password, and a key to set a new one. */
export function PasswordCell({ tenantId, person }: { tenantId: number; person: Person }) {
  const [shown, setShown] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [setting, setSetting] = useState(false);
  const [copied, setCopied] = useState(false);
  const toast = useToast();
  const router = useRouter();

  const toggle = async () => {
    if (shown) { setShown(null); return; }
    setBusy(true);
    try { setShown((await api<{ password: string }>(`/api/platform/licences/${tenantId}/people/${person.id}`)).password); }
    catch (e) { toast((e as Error).message, "error"); }
    setBusy(false);
  };
  const copy = () => { if (!shown) return; navigator.clipboard?.writeText(shown); setCopied(true); setTimeout(() => setCopied(false), 1500); };

  return (
    <div className="flex items-center gap-0.5">
      {shown ? (
        <button onClick={copy} title="Copy password" className="mr-1 inline-flex max-w-[170px] items-center gap-1.5 rounded-lg bg-surface-2 px-2 py-1 font-mono text-[14px] text-ink hover:ring-1 hover:ring-line">
          <span className="truncate">{shown}</span>{copied ? <Check size={13} className="shrink-0 text-emerald-600" /> : <Copy size={13} className="shrink-0 text-ink-3" />}
        </button>
      ) : (
        <span className="mr-1 w-[86px] tracking-[0.2em] text-ink-2" aria-label="Password hidden">••••••••</span>
      )}
      <button onClick={toggle} disabled={busy} className={iconBtn}
        aria-label={shown ? `Hide ${person.name}'s password` : `Show ${person.name}'s password`}
        title={shown ? "Hide" : person.viewable ? "Show password" : "Set before passwords could be shown. Use the key to set one."}>
        {shown ? <EyeOff size={17} /> : <Eye size={17} className={cx(!person.viewable && "opacity-45")} />}
      </button>
      <button onClick={() => setSetting(true)} className={iconBtn} aria-label={`Set a new password for ${person.name}`} title="Set a new password">
        <KeyRound size={16} />
      </button>
      <SetPasswordModal open={setting} onClose={() => setSetting(false)} tenantId={tenantId} person={person}
        onDone={(pw) => { setShown(pw); router.refresh(); }} />
    </div>
  );
}

/** Type the password you want (e.g. "Welcome 123"), or let Zentra make one. */
export function SetPasswordModal({ open, onClose, tenantId, person, onDone }: {
  open: boolean; onClose: () => void; tenantId: number; person: Person; onDone?: (password: string) => void;
}) {
  const [mode, setMode] = useState<"type" | "generate">("type");
  const [pw, setPw] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState<string | null>(null);
  const close = () => { setPw(""); setError(""); setMode("type"); onClose(); };
  const save = async () => {
    setBusy(true); setError("");
    try {
      const r = await api<{ password: string }>(`/api/platform/licences/${tenantId}/people/${person.id}`, { method: "POST", json: mode === "type" ? { password: pw } : {} });
      setDone(r.password); onDone?.(r.password); close();
    } catch (e) { setError((e as Error).message); }
    setBusy(false);
  };
  const ok = mode === "generate" || pw.trim().length >= 6;
  return (
    <>
      <Modal open={open} onClose={close} title={`New password for ${person.name}`} width={460}
        footer={<><Button onClick={close}>Cancel</Button><Button variant="primary" disabled={busy || !ok} onClick={save}>{busy ? "Saving…" : "Save password"}</Button></>}>
        <form className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); if (ok) save(); }}>
          <div className="grid grid-cols-2 gap-1 rounded-xl bg-surface-2 p-1 text-sm" role="radiogroup" aria-label="Password">
            {([["type", "Type my own"], ["generate", "Make one for me"]] as const).map(([k, l]) => (
              <button type="button" key={k} role="radio" aria-checked={mode === k} onClick={() => setMode(k)}
                className={cx("rounded-lg py-1.5 font-medium", mode === k ? "bg-surface text-ink shadow-[0_1px_2px_rgb(0_0_0/0.08)]" : "text-ink-2 hover:text-ink")}>{l}</button>
            ))}
          </div>
          {mode === "type" ? (
            <div>
              <Label hint="At least 6 characters">Password</Label>
              <Input autoFocus value={pw} onChange={(e) => setPw(e.target.value)} placeholder="e.g. Welcome 123" autoComplete="off" spellCheck={false} className="font-mono" />
            </div>
          ) : <p className="text-sm text-ink-2">Zentra makes a password like <span className="font-mono">Kp7m-Qx4r-Tz9w</span>.</p>}
          <p className="rounded-lg bg-amber-50 px-3 py-2 text-[13px] text-amber-950 dark:bg-amber-400/10 dark:text-amber-100">
            {person.email ?? person.name} will be signed out. The old password stops working in every company they sign in to.
          </p>
          {error && <p className="text-sm text-danger">{error}</p>}
          <button hidden />
        </form>
      </Modal>
      {done && <OneTimeSecret open onClose={() => setDone(null)} title={`New password for ${person.name}`} who={person.name} email={person.email}
        password={done} signInUrl={`${window.location.origin}/login`} note="You can see it again any time with the eye button." />}
    </>
  );
}

// ------------------------------------------------------------------ edit

export function EditLicenceModal({ open, onClose, row, countries }: { open: boolean; onClose: () => void; row: LicenceRow; countries: string[] }) {
  const start = { name: row.name, country: row.country, plan: row.plan, maxUsers: row.maxUsers, validUntil: row.validUntil, notes: row.notes ?? "" };
  const [f, setF] = useState(start);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const router = useRouter();
  const toast = useToast();
  const save = async () => {
    setBusy(true); setError("");
    try { await api(`/api/platform/licences/${row.id}`, { method: "PATCH", json: f }); toast("Licence saved"); onClose(); router.refresh(); }
    catch (e) { setError((e as Error).message); }
    setBusy(false);
  };
  const dirty = JSON.stringify(f) !== JSON.stringify(start);
  return (
    <Modal open={open} onClose={() => { setF(start); onClose(); }} title={`Edit ${row.name}`} width={560}
      footer={<><Button onClick={() => { setF(start); onClose(); }}>Cancel</Button><Button variant="primary" disabled={busy || !dirty || !f.name.trim()} onClick={save}>{busy ? "Saving…" : "Save changes"}</Button></>}>
      <form className="grid gap-4 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); save(); }}>
        <div className="sm:col-span-2"><Label>Company name</Label><Input autoFocus value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></div>
        <div><Label>Country</Label><Select value={f.country} onChange={(e) => setF({ ...f, country: e.target.value })}>{Array.from(new Set([...countries, f.country])).map((c) => <option key={c}>{c}</option>)}</Select></div>
        <div><Label>Plan</Label>
          <Select value={f.plan} onChange={(e) => setF({ ...f, plan: e.target.value, maxUsers: e.target.value === "Custom" ? f.maxUsers : PLANS[e.target.value] ?? f.maxUsers })}>
            {Array.from(new Set([...Object.keys(PLANS), f.plan])).map((p) => <option key={p}>{p}</option>)}
          </Select></div>
        <div><Label hint={`${row.users} in use`}>Users allowed</Label><Input type="number" min={1} max={1000} value={f.maxUsers} onChange={(e) => setF({ ...f, maxUsers: Number(e.target.value) })} /></div>
        <div><Label>Valid until</Label><Input type="date" value={f.validUntil} onChange={(e) => setF({ ...f, validUntil: e.target.value })} />
          <div className="mt-1.5 flex gap-1.5 text-xs">
            {[[1, "+1 month"], [6, "+6 months"], [12, "+1 year"]].map(([m, l]) => (
              <button type="button" key={m} onClick={() => setF({ ...f, validUntil: plus(f.validUntil, 0, m as number) })} className="rounded-full bg-surface-2 px-2.5 py-1 text-ink-2 hover:text-ink">{l}</button>
            ))}
          </div></div>
        <div className="sm:col-span-2"><Label hint="Only platform admins see this">Notes</Label><Input value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} placeholder="Billing contact, invoice number…" /></div>
        {error && <p className="text-sm text-danger sm:col-span-2">{error}</p>}
        <button hidden />
      </form>
    </Modal>
  );
}

// ------------------------------------------------------------------ pause

/** One line describing a pause, or null when there isn't one. */
export function pauseText(r: Pick<LicenceRow, "status" | "pauseScheduled" | "pausedFrom" | "pausedUntil">) {
  if (r.status === "suspended") return r.pausedUntil ? `Paused · resumes ${fmtDay(r.pausedUntil)}` : "Paused";
  if (r.pauseScheduled && r.pausedFrom) return `Pauses ${fmtDay(r.pausedFrom)}`;
  return null;
}

export function PauseModal({ open, onClose, row, today }: { open: boolean; onClose: () => void; row: LicenceRow; today: string }) {
  const paused = row.status === "suspended", scheduled = row.pauseScheduled;
  const [from, setFrom] = useState(row.pausedFrom && row.pausedFrom >= today ? row.pausedFrom : today);
  const [until, setUntil] = useState(row.pausedUntil ?? "");
  const [reason, setReason] = useState(row.pauseReason ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const router = useRouter();
  const toast = useToast();

  const send = async (json: Record<string, unknown>, msg: string) => {
    setBusy(true); setError("");
    try { await api(`/api/platform/licences/${row.id}`, { method: "PATCH", json }); toast(msg); onClose(); router.refresh(); }
    catch (e) { setError((e as Error).message); }
    setBusy(false);
  };
  const pause = () => send({ pause: { from, until: until || null, reason } }, from === today ? `${row.name} is paused` : `Pause scheduled for ${fmtDay(from)}`);
  const resume = () => send({ resume: true }, scheduled && !paused ? "Scheduled pause cancelled" : `${row.name} is active again`);
  const valid = from >= today && (!until || until > from);

  return (
    <Modal open={open} onClose={onClose} title={paused ? `${row.name} is paused` : scheduled ? `Pause scheduled for ${row.name}` : `Pause ${row.name}`} width={500}
      footer={<>
        {(paused || scheduled) && <Button className="mr-auto" icon={<Play size={15} />} disabled={busy} onClick={resume}>{paused ? "Resume now" : "Cancel the pause"}</Button>}
        <Button onClick={onClose}>Close</Button>
        <Button variant="primary" icon={<Pause size={15} />} disabled={busy || !valid} onClick={pause}>
          {paused || scheduled ? "Save pause" : from === today ? "Pause now" : "Schedule pause"}
        </Button>
      </>}>
      <form className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); if (valid) pause(); }}>
        {(paused || scheduled) && (
          <p className="rounded-lg bg-surface-2 px-3 py-2 text-sm">
            {paused ? "Paused" : "Pauses"} from <strong>{fmtDay(row.pausedFrom ?? today)}</strong>{row.pausedUntil ? <>, resumes on <strong>{fmtDay(row.pausedUntil)}</strong></> : " until you resume it"}.
            {row.pauseReason && <span className="block text-ink-2">{row.pauseReason}</span>}
          </p>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <div><Label>Pause from</Label><Input type="date" min={today} value={from} onChange={(e) => setFrom(e.target.value)} />
            <div className="mt-1.5 flex gap-1.5 text-xs">
              <button type="button" onClick={() => setFrom(today)} className="rounded-full bg-surface-2 px-2.5 py-1 text-ink-2 hover:text-ink">Today</button>
              <button type="button" onClick={() => setFrom(plus(today, 1))} className="rounded-full bg-surface-2 px-2.5 py-1 text-ink-2 hover:text-ink">Tomorrow</button>
            </div></div>
          <div><Label hint="Optional">Resume on</Label><Input type="date" min={plus(from, 1)} value={until} onChange={(e) => setUntil(e.target.value)} />
            <div className="mt-1.5 flex gap-1.5 text-xs">
              {([["1 week", 7, 0], ["1 month", 0, 1]] as const).map(([l, d, m]) => (
                <button type="button" key={l} onClick={() => setUntil(plus(from, d, m))} className="rounded-full bg-surface-2 px-2.5 py-1 text-ink-2 hover:text-ink">{l}</button>
              ))}
              <button type="button" onClick={() => setUntil("")} className="rounded-full bg-surface-2 px-2.5 py-1 text-ink-2 hover:text-ink">No end date</button>
            </div></div>
        </div>
        <div><Label hint="Only platform admins see this">Reason</Label><Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Payment pending, on holiday" /></div>
        <p className="text-[13px] text-ink-2">
          While paused, their team is signed out and can&apos;t sign in. Nothing is deleted, and leads from Meta and Google keep arriving.
          The valid-until date ({fmtDay(row.validUntil)}) doesn&apos;t change; extend it with Edit if you want to give the time back.
        </p>
        {until && until <= from && <p className="text-sm text-danger">The resume date must be after the pause starts.</p>}
        {error && <p className="text-sm text-danger">{error}</p>}
        <button hidden />
      </form>
    </Modal>
  );
}

// ------------------------------------------------------------------ delete

export function DeleteModal({ open, onClose, name, id, afterDelete }: { open: boolean; onClose: () => void; name: string; id: number; afterDelete?: () => void }) {
  const [typed, setTyped] = useState(""); const [error, setError] = useState(""); const [busy, setBusy] = useState(false);
  const router = useRouter(); const toast = useToast();
  const del = async () => {
    setBusy(true);
    try {
      await api(`/api/platform/licences/${id}`, { method: "DELETE", json: { confirm: typed } });
      toast(`${name} deleted`); onClose(); afterDelete?.(); router.refresh();
    } catch (e) { setError((e as Error).message); }
    setBusy(false);
  };
  return (
    <Modal open={open} onClose={() => { setTyped(""); onClose(); }} title={`Delete ${name}?`} width={460}
      footer={<><Button onClick={() => { setTyped(""); onClose(); }}>Keep it</Button><Button className={cx("!bg-rose-600 !text-white", typed !== name && "opacity-50")} disabled={busy || typed !== name} onClick={del}>Delete everything</Button></>}>
      <p className="text-sm text-ink-2">
        Every lead, task, note, email, file, login and setting for this company is removed, and it can&apos;t be undone.
        If you might need the data, use <strong className="text-ink">Export data</strong> on the licence first. To stop them using Zentra for a while, pause it instead.
      </p>
      <p className="mt-3 text-sm">Type <strong>{name}</strong> to confirm.</p>
      <Input className="mt-1.5" value={typed} onChange={(e) => setTyped(e.target.value)} aria-label="Company name" autoComplete="off" />
      {error && <p className="mt-2 text-sm text-danger">{error}</p>}
    </Modal>
  );
}

// ------------------------------------------------------------------ row icons

/** Edit, pause/resume and delete icons for one licence. */
export function LicenceIcons({ row, countries, today }: { row: LicenceRow; countries: string[]; today: string }) {
  const [open, setOpen] = useState<"edit" | "pause" | "delete" | null>(null);
  const paused = row.status === "suspended";
  return (
    <>
      <button onClick={() => setOpen("edit")} className={iconBtn} aria-label={`Edit ${row.name}`} title="Edit"><Pencil size={17} /></button>
      <button onClick={() => setOpen("pause")} className={cx(iconBtn, (paused || row.pauseScheduled) && "text-amber-600")}
        aria-label={paused ? `Resume ${row.name}` : `Pause ${row.name}`} title={paused ? "Paused. Click to resume" : row.pauseScheduled ? "Pause scheduled" : "Pause"}>
        {paused ? <Play size={17} /> : <Pause size={17} />}
      </button>
      <button onClick={() => setOpen("delete")} className={cx(iconBtn, "hover:!bg-rose-50 hover:!text-rose-600 dark:hover:!bg-rose-500/10")} aria-label={`Delete ${row.name}`} title="Delete"><Trash2 size={17} /></button>
      {open === "edit" && <EditLicenceModal open onClose={() => setOpen(null)} row={row} countries={countries} />}
      {open === "pause" && <PauseModal open onClose={() => setOpen(null)} row={row} today={today} />}
      <DeleteModal open={open === "delete"} onClose={() => setOpen(null)} name={row.name} id={row.id} />
    </>
  );
}
