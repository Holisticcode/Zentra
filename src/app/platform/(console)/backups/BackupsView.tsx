"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { DatabaseBackup, Download } from "lucide-react";
import { api, useToast } from "@/components/ui";
import { PageTitle, Panel, PillButton, ago } from "../../kit";

const size = (b: number) => (b > 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);

export function BackupsView({ files, dir }: { files: { name: string; size: number; at: string }[] | null; dir: string }) {
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  const toast = useToast();
  const run = async () => {
    setBusy(true);
    try { const r = await api<{ name: string }>("/api/platform/backups", { method: "POST" }); toast(`Saved ${r.name}`); router.refresh(); }
    catch (e) { toast((e as Error).message, "error"); }
    setBusy(false);
  };
  return (
    <div className="flex flex-col gap-7">
      <PageTitle title="Backups" sub="Whole-database copies (every company). Updates make one automatically and the latest 14 are kept."
        action={<PillButton onClick={run} disabled={busy || !files}><DatabaseBackup size={18} /> {busy ? "Backing up…" : "Back up now"}</PillButton>} />
      <Panel title={`In ${dir}`} sub="To restore one, ask your server admin — restoring replaces every company's data with that copy. For one company, use Export data on its licence.">
        {files === null ? (
          <p className="px-5 py-10 text-center text-sm text-ink-2">The backup folder doesn&apos;t exist here. On the server it&apos;s created by the installer.</p>
        ) : (
          <ul className="divide-y divide-line">
            {files.map((f) => (
              <li key={f.name} className="flex items-center gap-4 px-5 py-3.5">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-mono text-[14px]">{f.name}</p>
                  <p className="text-[13px] text-ink-2">{new Date(f.at).toLocaleString("en-AU", { dateStyle: "medium", timeStyle: "short" })} · {ago(f.at).toLowerCase()} · {size(f.size)}</p>
                </div>
                <a href={`/api/platform/backups/download?name=${encodeURIComponent(f.name)}`} className="inline-flex items-center gap-1.5 rounded-full bg-surface-2 px-3.5 py-2 text-sm font-medium hover:bg-line"><Download size={15} /> Download</a>
              </li>
            ))}
            {!files.length && <li className="px-5 py-10 text-center text-sm text-ink-2">No backups yet. Click Back up now to make the first one.</li>}
          </ul>
        )}
      </Panel>
    </div>
  );
}
