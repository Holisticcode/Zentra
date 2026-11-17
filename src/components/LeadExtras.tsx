"use client";
// Extra tabs on the lead pop-up: the lead's emails from your mailbox, its calls and its files.
import { useCallback, useEffect, useState } from "react";
import { Download, FileText, PhoneIncoming, PhoneOutgoing, Play, Reply, Send, Upload } from "lucide-react";
import { Button, api, cx, useToast } from "./ui";
import { useWorkspace } from "./workspace";
import { Composer } from "@/app/(app)/email/EmailView";

type Mail = { id: string; folder: string; fromAddr: string | null; fromName: string | null; toAddrs: string[]; subject: string | null; sentAt: string | null; snippet: string | null };
type Full = Mail & { textBody: string | null; messageId: string | null };

export function LeadInbox({ contactId, email }: { contactId: string; email: string | null }) {
  const toast = useToast();
  const [items, setItems] = useState<Mail[] | null>(null);
  const [connected, setConnected] = useState(true);
  const [open, setOpen] = useState<Full | null>(null);
  const [compose, setCompose] = useState<{ to: string; subject: string; body: string; replyTo?: string; contactId: string } | null>(null);
  const load = useCallback(() => api<{ items: Mail[]; account: unknown }>(`/api/mail/messages?contact=${contactId}`).then((r) => { setItems(r.items); setConnected(!!r.account); }).catch((e) => toast(e.message, "error")), [contactId, toast]);
  useEffect(() => { load(); }, [load]);
  const read = async (m: Mail) => { if (open?.id === m.id) return setOpen(null); setOpen(await api<Full>(`/api/mail/messages/${m.id}`)); };
  if (!connected) return <p className="text-sm text-ink-2">Connect your mailbox under <a href="/email" className="text-brand-ink hover:underline">Email</a> to send from Zentra and see this lead&apos;s replies here.</p>;
  return (
    <div className="flex flex-col gap-3">
      <div><Button size="sm" variant="primary" icon={<Send size={14} />} disabled={!email} onClick={() => setCompose({ to: email ?? "", subject: "", body: "", contactId })}>{email ? `Email ${email}` : "No email address on this lead"}</Button></div>
      {items?.length === 0 && <p className="text-sm text-ink-2">No emails with this lead in your mailbox yet.</p>}
      <ul className="flex flex-col gap-2">
        {items?.map((m) => (
          <li key={m.id} className="rounded-xl border border-line">
            <button onClick={() => read(m)} className="block w-full px-4 py-2.5 text-left">
              <p className="flex justify-between gap-2 text-[13px]"><span className={cx("font-medium", m.folder === "Sent" ? "text-ink-2" : "")}>{m.folder === "Sent" ? "You" : m.fromName ?? m.fromAddr}</span><span className="text-ink-3">{m.sentAt && new Date(m.sentAt).toLocaleString("en-AU", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}</span></p>
              <p className="truncate text-sm">{m.subject || "(no subject)"}</p>
              {open?.id !== m.id && <p className="truncate text-xs text-ink-3">{m.snippet}</p>}
            </button>
            {open?.id === m.id && (
              <div className="border-t border-line px-4 py-3">
                <pre className="max-h-72 overflow-y-auto whitespace-pre-wrap font-sans text-[13px] text-ink-2">{open.textBody}</pre>
                <Button size="sm" className="mt-2" icon={<Reply size={13} />} onClick={() => setCompose({ to: m.folder === "Sent" ? m.toAddrs.join(", ") : m.fromAddr ?? "", subject: /^re:/i.test(m.subject ?? "") ? m.subject ?? "" : `Re: ${m.subject ?? ""}`, body: "", replyTo: m.id, contactId })}>Reply</Button>
              </div>
            )}
          </li>
        ))}
      </ul>
      {compose && <Composer draft={compose} onClose={() => setCompose(null)} onSent={() => { setCompose(null); load(); }} />}
    </div>
  );
}

type Call = { c: { id: string; direction: string; startedAt: string; durationSec: number; outcome: string | null; summary: string | null; recordingUrl: string | null; provider: string }; memberName: string | null };
export function LeadCalls({ contactId }: { contactId: string }) {
  const [rows, setRows] = useState<Call[] | null>(null);
  useEffect(() => { api<{ rows: Call[] }>(`/api/calls?contact=${contactId}&from=2000-01-01`).then((r) => setRows(r.rows)).catch(() => setRows([])); }, [contactId]);
  if (rows?.length === 0) return <p className="text-sm text-ink-2">No calls recorded yet. Use Log call, or connect your phone system under Config → API & integrations.</p>;
  return (
    <ul className="flex flex-col gap-2">
      {rows?.map(({ c, memberName }) => (
        <li key={c.id} className="flex gap-3 rounded-xl border border-line px-4 py-2.5">
          {c.direction === "inbound" ? <PhoneIncoming size={16} className="mt-0.5 text-sky-600" /> : <PhoneOutgoing size={16} className="mt-0.5 text-ink-3" />}
          <div className="min-w-0 flex-1 text-[13px]">
            <p><strong className="font-medium">{memberName ?? "Someone"}</strong> · {new Date(c.startedAt).toLocaleString("en-AU", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}{c.durationSec ? ` · ${Math.floor(c.durationSec / 60)}m ${c.durationSec % 60}s` : ""}{c.outcome ? ` · ${c.outcome}` : ""}</p>
            {c.summary && <p className="text-ink-2">{c.summary}</p>}
            {c.recordingUrl && /^https?:\/\//.test(c.recordingUrl) && <a href={c.recordingUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-brand-ink hover:underline"><Play size={11} /> Recording</a>}
          </div>
          <span className="text-[11px] text-ink-3">{c.provider === "manual" ? "Zentra" : c.provider}</span>
        </li>
      ))}
    </ul>
  );
}

type Doc = { d: { id: string; name: string; size: number; storage: string; webLink: string | null; createdAt: string }; uploader: string | null };
export function LeadFiles({ contactId }: { contactId: string }) {
  const ws = useWorkspace();
  const toast = useToast();
  const [docs, setDocs] = useState<Doc[] | null>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => api<Doc[]>(`/api/documents?contact=${contactId}`).then(setDocs).catch(() => setDocs([])), [contactId]);
  useEffect(() => { load(); }, [load]);
  const upload = async (files: FileList) => {
    setBusy(true);
    for (const f of Array.from(files)) {
      const fd = new FormData(); fd.append("file", f); fd.append("contactId", contactId);
      try { await api("/api/documents", { method: "POST", body: fd }); } catch (e) { toast((e as Error).message, "error"); }
    }
    setBusy(false); load();
  };
  return (
    <div className="flex flex-col gap-3">
      {(ws.me.perms.documents ?? 0) >= 2 && (
        <label className={cx("inline-flex w-fit cursor-pointer items-center gap-1.5 rounded-lg border border-line px-3 py-1.5 text-[13px] hover:bg-surface-2", busy && "opacity-60")}>
          <Upload size={14} />{busy ? "Uploading…" : "Attach a file"}<input type="file" multiple className="sr-only" onChange={(e) => e.target.files && upload(e.target.files)} />
        </label>
      )}
      {docs?.length === 0 && <p className="text-sm text-ink-2">No files on this lead yet.</p>}
      <ul className="flex flex-col gap-1.5">
        {docs?.map(({ d, uploader }) => (
          <li key={d.id} className="flex items-center gap-2.5 rounded-lg border border-line px-3 py-2 text-[13px]">
            <FileText size={15} className="text-ink-3" /><span className="min-w-0 flex-1 truncate">{d.name}</span><span className="text-xs text-ink-3">{uploader}</span>
            <a href={d.storage === "drive" ? d.webLink ?? "#" : `/api/documents/${d.id}`} target={d.storage === "drive" ? "_blank" : undefined} rel="noreferrer" className="text-ink-2 hover:text-ink" aria-label={`Download ${d.name}`}><Download size={14} /></a>
          </li>
        ))}
      </ul>
    </div>
  );
}
