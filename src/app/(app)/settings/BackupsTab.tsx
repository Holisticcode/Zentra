"use client";
import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { CloudUpload, Download, HardDriveDownload } from "lucide-react";
import { Button, Input, Label, Select, api, useToast } from "@/components/ui";
import { Panel } from "./SettingsView";

type B = { configured: boolean; connected: boolean; account: string | null; frequency: string; keep: number; folder: string; lastAt: string | null; lastStatus: string | null };

/** Scheduled backups of this company to its own OneDrive, and a download-now button. */
export function BackupsTab() {
  const toast = useToast();
  const params = useSearchParams();
  const [b, setB] = useState<B | null>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => api<B>("/api/backups").then(setB).catch((e) => toast(e.message, "error")), [toast]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    const s = params.get("onedrive");
    if (s === "connected") toast("OneDrive connected"); else if (s === "cancelled") toast("OneDrive wasn't connected", "error");
  }, [params, toast]);
  const save = async (patch: Partial<B> & { disconnect?: boolean }) => {
    try { await api("/api/backups", { method: "PATCH", json: patch }); await load(); toast(patch.disconnect ? "OneDrive disconnected" : "Saved"); }
    catch (e) { toast((e as Error).message, "error"); }
  };
  const runNow = async () => {
    setBusy(true);
    try { const r = await api<{ status: string }>("/api/backups/run", { method: "POST" }); toast(r.status); load(); }
    catch (e) { toast((e as Error).message, "error"); load(); }
    setBusy(false);
  };
  if (!b) return <Panel title="Backups"><p className="text-sm text-ink-2">Loading…</p></Panel>;
  return (
    <Panel title="Backups" sub="A backup is one .zip with all of this company's records (leads, tasks, messages, employees, settings…), a leads spreadsheet and uploaded files. Passwords and access keys are never included. Only this company's data goes into it.">
      <div className="flex flex-col gap-5">
        <section className="flex flex-wrap items-center gap-3 rounded-xl border border-line p-4">
          <HardDriveDownload size={20} className="text-brand" />
          <div className="min-w-0 flex-1"><p className="font-medium">Download a backup now</p><p className="text-[13px] text-ink-2">Saves the .zip to this computer. Works without OneDrive.</p></div>
          <a href="/api/backups/download"><Button icon={<Download size={15} />}>Download backup</Button></a>
        </section>

        <section className="rounded-xl border border-line p-4">
          <div className="flex flex-wrap items-center gap-3">
            <CloudUpload size={20} className="text-brand" />
            <div className="min-w-0 flex-1">
              <p className="font-medium">Automatic backups to OneDrive</p>
              <p className="text-[13px] text-ink-2">{b.connected ? <>Connected to <strong className="text-ink">{b.account ?? "your OneDrive"}</strong>.</> : "Connect the OneDrive account the backups should go to (personal or work)."}</p>
            </div>
            {b.connected
              ? <Button variant="ghost" onClick={() => confirm("Disconnect OneDrive? Scheduled backups stop; files already in OneDrive stay there.") && save({ disconnect: true })}>Disconnect</Button>
              : b.configured ? <a href="/api/backups/onedrive/connect"><Button variant="primary">Connect OneDrive</Button></a> : null}
          </div>
          {!b.configured && (
            <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-[13px] text-amber-900 dark:bg-amber-400/10 dark:text-amber-200">
              OneDrive isn&apos;t switched on for this server yet. Your Zentra provider adds a Microsoft app (MS_OAUTH_CLIENT_ID and MS_OAUTH_CLIENT_SECRET) once; then each company connects its own OneDrive here. Meanwhile you can download backups above.
            </p>
          )}
          {b.connected && (
            <>
              <div className="mt-4 grid gap-3 sm:grid-cols-3">
                <div><Label>How often</Label>
                  <Select value={b.frequency} onChange={(e) => save({ frequency: e.target.value })}>
                    <option value="off">Off</option><option value="daily">Every day</option><option value="weekly">Every week</option><option value="monthly">Every month (on the 1st)</option>
                  </Select></div>
                <div><Label hint="older ones are deleted">Keep the last</Label>
                  <Input type="number" min={1} max={120} defaultValue={b.keep} onBlur={(e) => Number(e.target.value) !== b.keep && save({ keep: Number(e.target.value) })} /></div>
                <div><Label>OneDrive folder</Label>
                  <Input defaultValue={b.folder} onBlur={(e) => e.target.value.trim() !== b.folder && save({ folder: e.target.value })} /></div>
              </div>
              <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-line pt-4">
                <Button onClick={runNow} disabled={busy} icon={<CloudUpload size={15} />}>{busy ? "Backing up…" : "Back up to OneDrive now"}</Button>
                <p className="min-w-0 flex-1 text-[13px] text-ink-2">
                  {b.lastAt ? <>Last backup {new Date(b.lastAt).toLocaleString("en-AU", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" })}. </> : "No backup yet. "}
                  {b.lastStatus && <span className={b.lastStatus.startsWith("Failed") ? "text-danger" : ""}>{b.lastStatus}</span>}
                </p>
              </div>
              <p className="mt-2 text-[12.5px] text-ink-3">Scheduled backups run after 2 am. If one fails, Zentra tries again a few hours later and shows the reason here.</p>
            </>
          )}
        </section>
      </div>
    </Panel>
  );
}
