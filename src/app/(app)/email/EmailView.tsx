"use client";
import { useCallback, useEffect, useState } from "react";
import { ArrowLeft, Inbox, Paperclip, PenSquare, RefreshCw, Reply, Search, Send, Settings2 } from "lucide-react";
import { Button, Input, Label, Modal, Select, Toggle, api, cx, useToast } from "@/components/ui";
import { useContactPanel, useWorkspace } from "@/components/workspace";

type Account = { id: string; email: string; displayName: string | null; lastSyncAt: string | null; lastError: string | null; imapHost: string; imapPort: number; smtpHost: string; smtpPort: number; username: string };
type Item = { id: string; folder: string; fromAddr: string | null; fromName: string | null; toAddrs: string[]; subject: string | null; sentAt: string | null; snippet: string | null; seen: boolean; hasAttachments: boolean; contactId: string | null; contactName: string | null };
type Full = Item & { textBody: string | null; htmlBody: string | null; ccAddrs: string[]; messageId: string | null; thread: { id: string; folder: string; fromName: string | null; fromAddr: string | null; sentAt: string | null; snippet: string | null }[] };
type Preset = { imapHost: string; imapPort: number; smtpHost: string; smtpPort: number; note: string };

const when = (iso: string | null) => {
  if (!iso) return "";
  const d = new Date(iso);
  return d.toDateString() === new Date().toDateString() ? d.toLocaleTimeString("en-AU", { hour: "numeric", minute: "2-digit" }) : d.toLocaleDateString("en-AU", { day: "numeric", month: "short" });
};
/** Email HTML is shown in a sandboxed frame: no scripts, no forms, no access to Zentra. */
const frameDoc = (html: string) => `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src https: data:; style-src 'unsafe-inline'; font-src https: data:"><base target="_blank"><style>body{font:14px/1.55 -apple-system,Segoe UI,Helvetica,Arial,sans-serif;color:#172033;margin:0;padding:4px;word-wrap:break-word}img{max-width:100%;height:auto}</style>${html}`;

export function EmailView() {
  const toast = useToast();
  const [account, setAccount] = useState<Account | null | undefined>(undefined);
  const [folder, setFolder] = useState<"INBOX" | "Sent">("INBOX");
  const [items, setItems] = useState<Item[]>([]);
  const [q, setQ] = useState("");
  const [sel, setSel] = useState<Full | null>(null);
  const [compose, setCompose] = useState<{ to: string; cc?: string; subject: string; body: string; replyTo?: string; contactId?: string | null } | null>(null);
  const [setup, setSetup] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const panel = useContactPanel();

  const load = useCallback(() => {
    const p = new URLSearchParams({ folder, ...(q.trim() ? { q: q.trim() } : {}) });
    api<{ items: Item[]; account: Account | null }>(`/api/mail/messages?${p}`).then((r) => { setItems(r.items); setAccount(r.account); }).catch((e) => toast(e.message, "error"));
  }, [folder, q, toast]);
  useEffect(() => { const t = setTimeout(load, q ? 250 : 0); return () => clearTimeout(t); }, [load, q]);
  useEffect(() => { const t = setInterval(load, 60_000); return () => clearInterval(t); }, [load]);

  const sync = async () => {
    setSyncing(true);
    try { const r = await api<{ added: number; error: string | null }>("/api/mail/sync", { method: "POST" }); if (r.error) toast(r.error, "error"); else toast(r.added ? `${r.added} new` : "Up to date"); load(); }
    catch (e) { toast((e as Error).message, "error"); }
    setSyncing(false);
  };
  const open = async (it: Item) => {
    try { setSel(await api<Full>(`/api/mail/messages/${it.id}`)); setItems((xs) => xs.map((x) => (x.id === it.id ? { ...x, seen: true } : x))); }
    catch (e) { toast((e as Error).message, "error"); }
  };
  const reply = (m: Full) => {
    const quoted = (m.textBody ?? "").split("\n").slice(0, 40).map((l) => `> ${l}`).join("\n");
    setCompose({
      to: m.folder === "Sent" ? m.toAddrs.join(", ") : m.fromAddr ?? "", subject: /^re:/i.test(m.subject ?? "") ? m.subject ?? "" : `Re: ${m.subject ?? ""}`,
      body: `\n\nOn ${new Date(m.sentAt ?? Date.now()).toLocaleString("en-AU")}, ${m.fromName ?? m.fromAddr} wrote:\n${quoted}`, replyTo: m.id, contactId: m.contactId,
    });
  };

  if (account === undefined) return <p className="py-20 text-center text-sm text-ink-2">Loading…</p>;
  if (account === null || setup) return <ConnectForm existing={account} onDone={() => { setSetup(false); load(); }} onCancel={account ? () => setSetup(false) : undefined} />;

  return (
    <div className="mx-auto flex h-[calc(100dvh-7.5rem)] max-w-[1500px] flex-col overflow-hidden rounded-2xl border border-line bg-surface">
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-2.5">
        <Button variant="primary" icon={<PenSquare size={15} />} onClick={() => setCompose({ to: "", subject: "", body: "" })}>Compose</Button>
        <div className="flex rounded-lg border border-line p-0.5">
          {(["INBOX", "Sent"] as const).map((f) => <button key={f} onClick={() => { setFolder(f); setSel(null); }} className={cx("rounded-md px-3 py-1 text-[13px]", folder === f ? "bg-surface-2 font-semibold" : "text-ink-2")}>{f === "INBOX" ? "Inbox" : "Sent"}</button>)}
        </div>
        <label className="relative min-w-48 flex-1"><Search size={15} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-3" /><span className="sr-only">Search mail</span>
          <Input className="pl-8" placeholder="Search subject, sender or text" value={q} onChange={(e) => setQ(e.target.value)} /></label>
        <span className="hidden text-xs text-ink-3 lg:inline">{account.email} · {account.lastSyncAt ? `synced ${when(account.lastSyncAt)}` : "not synced yet"}</span>
        <Button variant="ghost" size="sm" onClick={sync} disabled={syncing} aria-label="Check for new mail" title="Check for new mail"><RefreshCw size={15} className={cx(syncing && "animate-spin")} /></Button>
        <Button variant="ghost" size="sm" onClick={() => setSetup(true)} aria-label="Mailbox settings" title="Mailbox settings"><Settings2 size={15} /></Button>
      </div>
      {account.lastError && <p className="border-b border-line bg-amber-500/10 px-4 py-2 text-[13px] text-amber-800 dark:text-amber-300">Last sync failed: {account.lastError}</p>}
      <div className="flex min-h-0 flex-1">
        <ul className={cx("w-full overflow-y-auto border-r border-line md:w-[380px]", sel && "hidden md:block")}>
          {items.map((it) => (
            <li key={it.id}>
              <button onClick={() => open(it)} className={cx("block w-full border-b border-line px-4 py-2.5 text-left hover:bg-surface-2", sel?.id === it.id && "bg-brand-softer")}>
                <span className="flex items-baseline justify-between gap-2">
                  <span className={cx("truncate text-[13.5px]", !it.seen ? "font-semibold" : "text-ink-2")}>{folder === "Sent" ? `To: ${it.toAddrs.join(", ")}` : it.fromName || it.fromAddr}</span>
                  <span className="shrink-0 text-[11.5px] text-ink-3">{when(it.sentAt)}</span>
                </span>
                <span className={cx("block truncate text-[13px]", !it.seen && "font-medium")}>{it.subject || "(no subject)"}</span>
                <span className="flex items-center gap-2"><span className="min-w-0 flex-1 truncate text-[12.5px] text-ink-3">{it.snippet}</span>{it.hasAttachments && <Paperclip size={12} className="text-ink-3" />}{it.contactName && <span className="shrink-0 rounded-full bg-brand-soft px-1.5 text-[11px] text-brand-ink">{it.contactName}</span>}</span>
              </button>
            </li>
          ))}
          {!items.length && <li className="px-6 py-16 text-center text-sm text-ink-2"><Inbox className="mx-auto mb-2 text-ink-3" />{q ? "Nothing matches." : "No mail from the last 30 days yet. New mail arrives every few minutes."}</li>}
        </ul>
        <section className={cx("min-w-0 flex-1 flex-col", sel ? "flex" : "hidden md:flex")}>
          {!sel ? <p className="m-auto text-sm text-ink-3">Pick an email to read it.</p> : (
            <>
              <header className="border-b border-line px-5 py-3">
                <div className="flex items-start gap-2">
                  <button onClick={() => setSel(null)} className="mt-0.5 rounded p-1 text-ink-2 md:hidden" aria-label="Back"><ArrowLeft size={17} /></button>
                  <h2 className="min-w-0 flex-1 text-[17px] font-semibold">{sel.subject || "(no subject)"}</h2>
                  <Button size="sm" icon={<Reply size={14} />} onClick={() => reply(sel)}>Reply</Button>
                </div>
                <p className="mt-1 text-[13px] text-ink-2"><strong className="text-ink">{sel.fromName || sel.fromAddr}</strong> {sel.fromName && <span>&lt;{sel.fromAddr}&gt;</span>} · {sel.sentAt && new Date(sel.sentAt).toLocaleString("en-AU", { dateStyle: "medium", timeStyle: "short" })}</p>
                <p className="text-[12.5px] text-ink-3">To {sel.toAddrs.join(", ")}{sel.ccAddrs.length ? ` · Cc ${sel.ccAddrs.join(", ")}` : ""}</p>
                {sel.contactId && <button onClick={() => panel.open(sel.contactId!)} className="mt-2 rounded-full bg-brand-soft px-2.5 py-0.5 text-[12.5px] text-brand-ink hover:underline">Lead: {sel.contactName ?? "open lead"}</button>}
              </header>
              {sel.thread.length > 1 && (
                <div className="flex gap-1.5 overflow-x-auto border-b border-line px-5 py-2">
                  {sel.thread.map((t) => <button key={t.id} onClick={() => open({ id: t.id } as Item)} className={cx("shrink-0 rounded-full border px-2.5 py-0.5 text-[12px]", t.id === sel.id ? "border-brand bg-brand-soft text-brand-ink" : "border-line text-ink-2")}>{t.folder === "Sent" ? "You" : t.fromName ?? t.fromAddr} · {when(t.sentAt)}</button>)}
                </div>
              )}
              <div className="min-h-0 flex-1 overflow-y-auto bg-white px-5 py-4">
                {sel.htmlBody
                  ? <iframe title="Email" sandbox="allow-popups allow-popups-to-escape-sandbox" srcDoc={frameDoc(sel.htmlBody)} className="h-full min-h-[60vh] w-full border-0" />
                  : <pre className="whitespace-pre-wrap font-sans text-[14px] text-[#172033]">{sel.textBody}</pre>}
              </div>
            </>
          )}
        </section>
      </div>
      {compose && <Composer draft={compose} onClose={() => setCompose(null)} onSent={() => { setCompose(null); if (folder === "Sent") load(); }} />}
    </div>
  );
}

export function Composer({ draft, onClose, onSent }: { draft: { to: string; cc?: string; subject: string; body: string; replyTo?: string; contactId?: string | null }; onClose: () => void; onSent: () => void }) {
  const [f, setF] = useState({ cc: "", ...draft });
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const send = async () => {
    setBusy(true);
    try { await api("/api/mail/send", { method: "POST", json: f }); toast("Sent"); onSent(); }
    catch (e) { toast((e as Error).message, "error"); }
    setBusy(false);
  };
  return (
    <Modal open onClose={onClose} title={draft.replyTo ? "Reply" : "New email"} width={640}
      footer={<><Button onClick={onClose}>Discard</Button><Button variant="primary" icon={<Send size={14} />} disabled={busy || !f.to.trim()} onClick={send}>{busy ? "Sending…" : "Send"}</Button></>}>
      <div className="flex flex-col gap-2">
        <Input aria-label="To" placeholder="To" value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} autoFocus={!f.to} />
        <Input aria-label="Cc" placeholder="Cc (optional)" value={f.cc} onChange={(e) => setF({ ...f, cc: e.target.value })} />
        <Input aria-label="Subject" placeholder="Subject" value={f.subject} onChange={(e) => setF({ ...f, subject: e.target.value })} />
        <textarea aria-label="Message" rows={12} value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} autoFocus={!!f.to}
          className="w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm outline-none focus:border-brand focus:ring-3 focus:ring-brand/15" />
      </div>
    </Modal>
  );
}

function ConnectForm({ existing, onDone, onCancel }: { existing: Account | null; onDone: () => void; onCancel?: () => void }) {
  const ws = useWorkspace();
  const toast = useToast();
  const [presets, setPresets] = useState<Record<string, Preset>>({});
  const [kind, setKind] = useState("gmail");
  const [busy, setBusy] = useState(false);
  const [f, setF] = useState({
    email: existing?.email ?? ws.me.email ?? "", displayName: existing?.displayName ?? ws.me.name, password: existing ? "••••••••" : "", username: existing?.username ?? "",
    imapHost: existing?.imapHost ?? "imap.gmail.com", imapPort: existing?.imapPort ?? 993, imapSecure: true,
    smtpHost: existing?.smtpHost ?? "smtp.gmail.com", smtpPort: existing?.smtpPort ?? 465, smtpSecure: true,
  });
  useEffect(() => { api<{ presets: Record<string, Preset> }>("/api/mail/account").then((r) => setPresets(r.presets)); }, []);
  const pick = (k: string) => { setKind(k); const p = presets[k]; if (p) setF((x) => ({ ...x, ...p, smtpSecure: p.smtpPort !== 587 })); };
  const save = async () => {
    setBusy(true);
    try { const r = await api<{ added: number }>("/api/mail/account", { method: "POST", json: { ...f, username: f.username || f.email } }); toast(`Connected — ${r.added} recent emails pulled in`); onDone(); }
    catch (e) { toast((e as Error).message, "error"); }
    setBusy(false);
  };
  const disconnect = async () => { if (!confirm("Disconnect this mailbox? Its emails are removed from Zentra (not from your mailbox).")) return; await api("/api/mail/account", { method: "DELETE" }); onDone(); };
  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="text-[26px] font-semibold tracking-tight">{existing ? "Mailbox settings" : "Connect your mailbox"}</h1>
      <p className="mb-5 text-sm text-ink-2">Send and receive from your own address inside Zentra. Emails with a lead are shown on that lead automatically. Your password is stored encrypted and only used to sync your own mail.</p>
      <form className="grid gap-4 rounded-2xl border border-line bg-surface p-5 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); save(); }}>
        <div className="sm:col-span-2"><Label>Provider</Label>
          <Select value={kind} onChange={(e) => pick(e.target.value)}>
            <option value="gmail">Gmail / Google Workspace</option><option value="outlook">Outlook / Microsoft 365</option><option value="zoho">Zoho Mail</option><option value="hostinger">Hostinger email</option><option value="other">Other (IMAP/SMTP)</option>
          </Select>
          {presets[kind] && <p className="mt-1.5 text-[12.5px] text-ink-3">{presets[kind].note}</p>}
        </div>
        <div><Label>Your email</Label><Input type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></div>
        <div><Label>Name on emails</Label><Input value={f.displayName} onChange={(e) => setF({ ...f, displayName: e.target.value })} /></div>
        <div><Label hint={kind === "gmail" ? "app password" : undefined}>Password</Label><Input type="password" autoComplete="new-password" value={f.password} onFocus={(e) => e.target.value.startsWith("••") && setF({ ...f, password: "" })} onChange={(e) => setF({ ...f, password: e.target.value })} /></div>
        <div><Label hint="if different from email">Username</Label><Input value={f.username} onChange={(e) => setF({ ...f, username: e.target.value })} placeholder={f.email} /></div>
        <details className="sm:col-span-2" open={kind === "other"}>
          <summary className="cursor-pointer text-[13px] font-medium text-ink-2">Server settings</summary>
          <div className="mt-3 grid gap-3 sm:grid-cols-[1fr_90px_auto]">
            <div><Label>Incoming (IMAP)</Label><Input value={f.imapHost} onChange={(e) => setF({ ...f, imapHost: e.target.value })} /></div>
            <div><Label>Port</Label><Input type="number" value={f.imapPort} onChange={(e) => setF({ ...f, imapPort: Number(e.target.value) })} /></div>
            <label className="flex items-end gap-2 pb-2 text-[13px]"><Toggle checked={f.imapSecure} onChange={(v) => setF({ ...f, imapSecure: v })} label="IMAP SSL" /> SSL</label>
            <div><Label>Outgoing (SMTP)</Label><Input value={f.smtpHost} onChange={(e) => setF({ ...f, smtpHost: e.target.value })} /></div>
            <div><Label>Port</Label><Input type="number" value={f.smtpPort} onChange={(e) => setF({ ...f, smtpPort: Number(e.target.value), smtpSecure: Number(e.target.value) !== 587 })} /></div>
            <label className="flex items-end gap-2 pb-2 text-[13px]"><Toggle checked={f.smtpSecure} onChange={(v) => setF({ ...f, smtpSecure: v })} label="SMTP SSL" /> SSL</label>
          </div>
        </details>
        <div className="flex flex-wrap gap-2 sm:col-span-2">
          <Button variant="primary" disabled={busy || !f.email || !f.password}>{busy ? "Checking sign-in…" : existing ? "Save" : "Connect mailbox"}</Button>
          {onCancel && <Button type="button" onClick={onCancel}>Cancel</Button>}
          {existing && <Button type="button" variant="danger" className="ml-auto" onClick={disconnect}>Disconnect</Button>}
        </div>
      </form>
    </div>
  );
}
