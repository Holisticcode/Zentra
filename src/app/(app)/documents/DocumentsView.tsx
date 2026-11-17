"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { ArrowLeft, Download, ExternalLink, Eye, FileText, Folder, HardDrive, Search, Trash2, Upload } from "lucide-react";
import { Button, Input, api, cx, useToast } from "@/components/ui";
import { useContactPanel, useWorkspace } from "@/components/workspace";

type Doc = { d: { id: string; name: string; mime: string | null; size: number; storage: string; webLink: string | null; contactId: string | null; createdAt: string }; contactName: string | null; uploader: string | null };
type DriveFile = { id: string; name: string; mimeType: string; size?: string; modifiedTime: string; webViewLink: string; iconLink?: string };
const size = (b: number) => (b > 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
const FOLDER = "application/vnd.google-apps.folder";

export function DocumentsView({ drive }: { drive: { configured: boolean; connected: boolean; account: string | null } }) {
  const ws = useWorkspace();
  const params = useSearchParams();
  const toast = useToast();
  const [tab, setTab] = useState<"server" | "drive">(params.get("drive") === "connected" ? "drive" : "server");
  const canUpload = (ws.me.perms.documents ?? 0) >= 2;
  useEffect(() => { if (params.get("drive") === "connected") toast("Google Drive connected"); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="mx-auto flex max-w-[1300px] flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[26px] font-semibold tracking-tight">Documents</h1>
          <p className="text-sm text-ink-2">Course files, enrolment forms and anything else the team shares — stored on your server or in your company&apos;s Google Drive.</p>
        </div>
        <div className="flex rounded-lg border border-line bg-surface p-0.5">
          <button onClick={() => setTab("server")} className={cx("flex items-center gap-1.5 rounded-md px-3 py-1.5 text-[13px]", tab === "server" ? "bg-surface-2 font-semibold" : "text-ink-2")}><HardDrive size={14} /> Zentra files</button>
          <button onClick={() => setTab("drive")} className={cx("flex items-center gap-1.5 rounded-md px-3 py-1.5 text-[13px]", tab === "drive" ? "bg-surface-2 font-semibold" : "text-ink-2")}>
            <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden><path fill="#0F9D58" d="M8 3h8l7 12h-8z" /><path fill="#4285F4" d="M23 15l-4 7H5l4-7z" /><path fill="#F4B400" d="M8 3L1 15l4 7 7-12z" /></svg> Google Drive
          </button>
        </div>
      </div>
      {tab === "server" ? <ServerFiles canUpload={canUpload} /> : <DriveFiles drive={drive} canUpload={canUpload} />}
    </div>
  );
}

function ServerFiles({ canUpload }: { canUpload: boolean }) {
  const toast = useToast();
  const panel = useContactPanel();
  const [docs, setDocs] = useState<Doc[] | null>(null);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [drag, setDrag] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const load = useCallback(() => api<Doc[]>(`/api/documents${q.trim() ? `?q=${encodeURIComponent(q.trim())}` : ""}`).then(setDocs).catch((e) => toast(e.message, "error")), [q, toast]);
  useEffect(() => { const t = setTimeout(load, 200); return () => clearTimeout(t); }, [load]);
  const upload = async (files: FileList | File[]) => {
    setBusy(true);
    for (const f of Array.from(files)) {
      const fd = new FormData(); fd.append("file", f); fd.append("target", "server");
      try { await api("/api/documents", { method: "POST", body: fd }); } catch (e) { toast(`${f.name}: ${(e as Error).message}`, "error"); }
    }
    setBusy(false); load();
  };
  const del = async (d: Doc["d"]) => { if (!confirm(`Delete ${d.name}?`)) return; await api(`/api/documents/${d.id}`, { method: "DELETE" }); load(); };
  const viewable = (m: string | null) => /^(image\/(png|jpeg|gif|webp)|application\/pdf)$/.test(m ?? "");

  return (
    <div className="flex flex-col gap-4">
      {canUpload && (
        <label onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)} onDrop={(e) => { e.preventDefault(); setDrag(false); upload(e.dataTransfer.files); }}
          className={cx("flex cursor-pointer items-center justify-center gap-3 rounded-2xl border-2 border-dashed px-6 py-7 text-sm transition-colors", drag ? "border-brand bg-brand-softer" : "border-line hover:border-line-strong", busy && "opacity-60")}>
          <Upload size={20} className="text-ink-3" /><span><strong>{busy ? "Uploading…" : "Drop files here or choose files"}</strong><span className="block text-xs text-ink-3">Up to 10 MB each. To attach a file to a lead, upload it from the lead.</span></span>
          <input ref={input} type="file" multiple className="sr-only" onChange={(e) => e.target.files && upload(e.target.files)} />
        </label>
      )}
      <label className="relative max-w-sm"><Search size={15} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-3" /><span className="sr-only">Search files</span>
        <Input className="pl-8" placeholder="Search files" value={q} onChange={(e) => setQ(e.target.value)} /></label>
      <div className="overflow-hidden rounded-2xl border border-line bg-surface">
        <ul className="divide-y divide-line">
          {docs?.map(({ d, contactName, uploader }) => (
            <li key={d.id} className="flex flex-wrap items-center gap-3 px-4 py-2.5">
              <FileText size={18} className="text-ink-3" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{d.name}</p>
                <p className="text-xs text-ink-3">{[d.storage === "drive" ? "Google Drive" : size(d.size), uploader, new Date(d.createdAt).toLocaleDateString("en-AU")].filter(Boolean).join(" · ")}</p>
              </div>
              {d.contactId && <button onClick={() => panel.open(d.contactId!)} className="rounded-full bg-brand-soft px-2 py-0.5 text-xs text-brand-ink hover:underline">{contactName}</button>}
              <div className="flex">
                {d.storage === "drive" ? <a href={d.webLink ?? "#"} target="_blank" rel="noreferrer" className="rounded-lg p-2 text-ink-2 hover:bg-surface-2" aria-label="Open in Drive"><ExternalLink size={15} /></a> : <>
                  {viewable(d.mime) && <a href={`/api/documents/${d.id}?view=1`} target="_blank" rel="noreferrer" className="rounded-lg p-2 text-ink-2 hover:bg-surface-2" aria-label={`View ${d.name}`}><Eye size={15} /></a>}
                  <a href={`/api/documents/${d.id}`} className="rounded-lg p-2 text-ink-2 hover:bg-surface-2" aria-label={`Download ${d.name}`}><Download size={15} /></a>
                </>}
                {canUpload && <button onClick={() => del(d)} className="rounded-lg p-2 text-ink-2 hover:bg-surface-2 hover:text-danger" aria-label={`Delete ${d.name}`}><Trash2 size={15} /></button>}
              </div>
            </li>
          ))}
          {docs?.length === 0 && <li className="px-4 py-14 text-center text-sm text-ink-2">{q ? "No files match." : "No files yet."}</li>}
          {docs === null && <li className="px-4 py-14 text-center text-sm text-ink-3">Loading…</li>}
        </ul>
      </div>
    </div>
  );
}

function DriveFiles({ drive, canUpload }: { drive: { configured: boolean; connected: boolean; account: string | null }; canUpload: boolean }) {
  const ws = useWorkspace();
  const toast = useToast();
  const [stack, setStack] = useState<{ id: string; name: string }[]>([]);
  const [data, setData] = useState<{ folder: { id: string; name: string; isRoot: boolean }; files: DriveFile[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const cur = stack[stack.length - 1];
  const load = useCallback(() => {
    if (!drive.connected) return;
    setData(null);
    api<typeof data>(`/api/drive/files${cur ? `?folder=${cur.id}` : ""}`).then(setData).catch((e) => toast(e.message, "error"));
  }, [cur, drive.connected, toast]);
  useEffect(() => { load(); }, [load]);
  const upload = async (files: FileList) => {
    setBusy(true);
    for (const f of Array.from(files)) {
      const fd = new FormData(); fd.append("file", f); fd.append("target", "drive"); if (cur) fd.append("driveFolderId", cur.id);
      try { await api("/api/documents", { method: "POST", body: fd }); } catch (e) { toast(`${f.name}: ${(e as Error).message}`, "error"); }
    }
    setBusy(false); load();
  };
  const disconnect = async () => { if (!confirm("Disconnect Google Drive? Files stay in Drive.")) return; await api("/api/drive/disconnect", { method: "POST" }); location.reload(); };

  if (!drive.configured) return <Notice title="Google Drive isn't switched on for this server yet" body="Your Zentra provider adds a Google sign-in key once (GOOGLE_OAUTH_CLIENT_ID on the server); after that each company can connect its own Drive here. Zentra files work without it." />;
  if (!drive.connected) return (
    <Notice title="Connect your company's Google Drive" body="Zentra makes a “Zentra” folder in the Drive you connect, and your team can browse it and upload to it from here.">
      {ws.me.isAdmin ? <a href="/api/drive/connect" className="mt-4 inline-flex h-9 items-center rounded-lg bg-brand px-4 text-sm font-medium text-white">Connect Google Drive</a> : <p className="mt-3 text-sm text-ink-3">Ask a workspace admin to connect it.</p>}
    </Notice>
  );
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        {stack.length > 0 && <Button size="sm" variant="ghost" icon={<ArrowLeft size={14} />} onClick={() => setStack((s) => s.slice(0, -1))}>Back</Button>}
        <p className="font-semibold">{data?.folder.name ?? "…"}</p>
        <span className="text-xs text-ink-3">{drive.account}</span>
        <div className="ml-auto flex gap-2">
          {canUpload && <label className={cx("inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg bg-brand px-3.5 text-sm font-medium text-white", busy && "opacity-60")}><Upload size={15} />{busy ? "Uploading…" : "Upload to Drive"}<input type="file" multiple className="sr-only" onChange={(e) => e.target.files && upload(e.target.files)} /></label>}
          {ws.me.isAdmin && <Button variant="ghost" onClick={disconnect}>Disconnect</Button>}
        </div>
      </div>
      <div className="overflow-hidden rounded-2xl border border-line bg-surface">
        <ul className="divide-y divide-line">
          {data?.files.map((f) => (
            <li key={f.id} className="flex items-center gap-3 px-4 py-2.5">
              {f.mimeType === FOLDER ? <Folder size={18} className="text-amber-500" /> : <FileText size={18} className="text-ink-3" />}
              {f.mimeType === FOLDER
                ? <button onClick={() => setStack((s) => [...s, { id: f.id, name: f.name }])} className="min-w-0 flex-1 truncate text-left text-sm font-medium hover:underline">{f.name}</button>
                : <a href={f.webViewLink} target="_blank" rel="noreferrer" className="min-w-0 flex-1 truncate text-sm font-medium hover:underline">{f.name}</a>}
              <span className="text-xs text-ink-3">{f.size ? size(Number(f.size)) : ""} {new Date(f.modifiedTime).toLocaleDateString("en-AU")}</span>
            </li>
          ))}
          {data?.files.length === 0 && <li className="px-4 py-14 text-center text-sm text-ink-2">This folder is empty.</li>}
          {!data && <li className="px-4 py-14 text-center text-sm text-ink-3">Loading…</li>}
        </ul>
      </div>
    </div>
  );
}

function Notice({ title, body, children }: { title: string; body: string; children?: React.ReactNode }) {
  return <div className="rounded-2xl border border-dashed border-line px-6 py-14 text-center"><p className="font-semibold">{title}</p><p className="mx-auto mt-1 max-w-md text-sm text-ink-2">{body}</p>{children}</div>;
}
