"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import Papa from "papaparse";
import { AlertTriangle, CheckCircle2, FileSpreadsheet, FileUp, RotateCcw } from "lucide-react";
import { Button, Select, Toggle, api, cx, notifyChanged, useToast } from "@/components/ui";
import { useWorkspace } from "@/components/workspace";
import {
  DATE_FIELDS, IGNORED_COLUMN, LEAD_FIELDS, autoMatch, detectDateOrder, isExcelDamaged, looksLikeBigin,
  type DateOrder, type ImportOptions, type ImportResult, type ImportRow,
} from "@/lib/leadimport-shared";
import { Panel } from "./SettingsView";

type Parsed = { name: string; headers: string[]; rows: Record<string, string>[] };
type Member = { id: string; name: string };
const CHUNK = 500;

/**
 * Lead uploader: drop a Bigin / Zoho / Meta export or any CSV or Excel file, check what will happen,
 * then import. Uploading the same export again updates those leads instead of duplicating them.
 */
export function ImportTab() {
  const ws = useWorkspace();
  const toast = useToast();
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<Parsed | null>(null);
  const [map, setMap] = useState<Record<string, string>>({});
  const [dateOrder, setDateOrder] = useState<DateOrder>("dmy");
  const [existing, setExisting] = useState<"update" | "skip">("update");
  const [keepExtras, setKeepExtras] = useState(true);
  const [owners, setOwners] = useState<Record<string, string>>({});
  const [team, setTeam] = useState<Member[]>([]);
  const [check, setCheck] = useState<ImportResult | null>(null);
  const [done, setDone] = useState<ImportResult | null>(null);
  const [busy, setBusy] = useState<"" | "reading" | "checking" | "importing">("");
  const [progress, setProgress] = useState(0);
  const canAddEmployees = ws.me.role === "owner" || (ws.me.perms.cfg_employees ?? 0) >= 2;

  useEffect(() => { api<Member[]>("/api/team").then((t) => setTeam(t.map((m) => ({ id: m.id, name: m.name })))).catch(() => {}); }, []);

  const load = async (f: File) => {
    setCheck(null); setDone(null); setBusy("reading");
    try {
      let parsed: Parsed;
      if (/\.xlsx$/i.test(f.name)) {
        const fd = new FormData(); fd.set("file", f);
        const res = await fetch("/api/contacts/import/parse", { method: "POST", body: fd });
        const j = await res.json();
        if (!res.ok) throw new Error(j.error ?? "Couldn't read that file.");
        parsed = { name: f.name, headers: j.headers, rows: j.rows };
      } else if (/\.(csv|txt)$/i.test(f.name) || f.type.includes("csv")) {
        parsed = await new Promise<Parsed>((ok, fail) => Papa.parse<Record<string, string>>(f, {
          header: true, skipEmptyLines: "greedy", transformHeader: (h) => h.replace(/^﻿/, "").trim(),
          complete: (r) => ok({ name: f.name, headers: (r.meta.fields ?? []).filter(Boolean), rows: r.data }), error: fail,
        }));
      } else throw new Error("Upload a .csv or .xlsx file.");
      if (!parsed.rows.length) throw new Error("That file has no rows.");
      if (parsed.rows.length > 10000) throw new Error("That file has more than 10,000 rows. Split it into smaller files.");
      const m = autoMatch(parsed.headers);
      setFile(parsed); setMap(m);
      const det = detectDateOrder(parsed.rows.flatMap((r) => DATE_FIELDS.map((k) => (m[k] ? r[m[k]] : "")).filter(Boolean)));
      setDateOrder(det.order ?? (ws.currency === "USD" ? "mdy" : "dmy"));
    } catch (e) { toast((e as Error).message, "error"); }
    finally { setBusy(""); }
  };

  // Owners named in the file, each matched to an employee by name, or added as a new one.
  const ownerNames = useMemo(() => (file && map.owner ? [...new Set(file.rows.map((r) => (r[map.owner] ?? "").trim()).filter(Boolean))].sort() : []), [file, map.owner]);
  useEffect(() => {
    setOwners((cur) => Object.fromEntries(ownerNames.map((n) => [n, cur[n] ?? team.find((t) => t.name.toLowerCase() === n.toLowerCase())?.id ?? (canAddEmployees ? "__new" : "")])));
  }, [ownerNames, team, canAddEmployees]);

  const detected = useMemo(() => (file ? detectDateOrder(file.rows.flatMap((r) => DATE_FIELDS.map((k) => (map[k] ? r[map[k]] : "")).filter(Boolean))) : null), [file, map]);
  const extras = useMemo(() => (file ? file.headers.filter((h) => !Object.values(map).includes(h) && !IGNORED_COLUMN.test(h) && file.rows.some((r) => (r[h] ?? "").trim())) : []), [file, map]);
  const damaged = useMemo(() => (file && map.phone ? file.rows.filter((r) => isExcelDamaged(r[map.phone])).length : 0), [file, map.phone]);
  const hasIdentity = !!(map.fullName || map.firstName || map.phone || map.email);

  const rows = (): ImportRow[] => (file?.rows ?? []).map((r, i) => ({
    line: i + 2,
    fields: Object.fromEntries(Object.entries(map).filter(([, h]) => h).map(([k, h]) => [k, r[h] ?? ""])),
    extras: keepExtras ? Object.fromEntries(extras.map((h) => [h, r[h] ?? ""])) : {},
  }));
  const options = (): ImportOptions => ({ dateOrder, existing, keepExtras, owners, fileName: file?.name });
  const invalidate = <T,>(fn: (v: T) => void) => (v: T) => { fn(v); setCheck(null); setDone(null); };

  const runCheck = async () => {
    setBusy("checking");
    try { setCheck(await api<ImportResult>("/api/contacts/import", { method: "POST", json: { rows: rows(), options: options(), dryRun: true } })); }
    catch (e) { toast((e as Error).message, "error"); }
    finally { setBusy(""); }
  };
  const runImport = async () => {
    setBusy("importing"); setProgress(0);
    const all = rows();
    const total: ImportResult = { created: 0, updated: 0, unchanged: 0, skipped: 0, newEmployees: [], problems: [] };
    try {
      for (let i = 0; i < all.length; i += CHUNK) {
        const r = await api<ImportResult>("/api/contacts/import", { method: "POST", json: { rows: all.slice(i, i + CHUNK), options: options() } });
        total.created += r.created; total.updated += r.updated; total.unchanged += r.unchanged; total.skipped += r.skipped;
        total.newEmployees.push(...r.newEmployees); total.problems.push(...r.problems);
        setProgress(Math.min(all.length, i + CHUNK));
      }
      setDone(total); setCheck(null); notifyChanged();
      toast(`${total.created} added, ${total.updated} updated`);
    } catch (e) { toast(`${(e as Error).message} — ${total.created + total.updated} rows were saved before this; uploading the file again carries on safely.`, "error"); setDone(total); }
    finally { setBusy(""); }
  };
  const reset = () => { setFile(null); setCheck(null); setDone(null); setMap({}); };

  return (
    <Panel title="Upload leads"
      sub="Drop an export from Bigin, Zoho, Meta or any CSV / Excel file. Columns are matched for you; check the result before anything is saved. Upload the same export again any time — leads already here are updated, not duplicated."
      actions={file ? <Button size="sm" variant="ghost" icon={<RotateCcw size={14} />} onClick={reset}>Choose another file</Button> : undefined}>
      {!file && (
        <>
          <button onClick={() => input.current?.click()} onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) load(f); }}
            className="flex w-full flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-line-strong bg-surface-2 px-6 py-10 text-center transition-colors hover:border-brand">
            <FileUp size={24} className="text-brand" />
            <span className="text-sm font-medium">{busy === "reading" ? "Reading the file…" : "Choose a CSV or Excel file, or drop it here"}</span>
            <span className="text-xs text-ink-3">Up to 10,000 rows. In Bigin: Contacts → ⋯ → Export.</span>
          </button>
          <input ref={input} type="file" accept=".csv,.xlsx,text/csv" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) load(f); e.target.value = ""; }} />
        </>
      )}

      {file && (
        <div className="flex flex-col gap-6">
          <div className="flex items-center gap-3 rounded-xl bg-brand-softer px-4 py-3">
            <FileSpreadsheet size={20} className="shrink-0 text-brand" />
            <div className="min-w-0 text-sm">
              <p className="truncate font-medium">{file.name}</p>
              <p className="text-ink-2">{file.rows.length} rows · {looksLikeBigin(file.headers) ? "Bigin export recognised" : `${file.headers.length} columns`} · {Object.keys(map).length} matched to lead fields</p>
            </div>
          </div>

          <section>
            <h3 className="mb-1 text-sm font-semibold">Columns</h3>
            <p className="mb-3 text-[13px] text-ink-2">Change any match that&apos;s wrong. {map.externalId ? <>“{map.externalId}” is used to recognise leads you&apos;ve uploaded before.</> : "Without a record ID, leads are recognised by email or mobile."}</p>
            <div className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
              {LEAD_FIELDS.map((fl) => (
                <label key={fl.key} className="grid grid-cols-[130px_1fr] items-center gap-3">
                  <span className={cx("text-[13px]", map[fl.key] ? "text-ink" : "text-ink-3")}>{fl.label}</span>
                  <Select value={map[fl.key] ?? ""} onChange={(e) => invalidate(setMap)({ ...Object.fromEntries(Object.entries(map).filter(([k, h]) => k !== fl.key && h !== e.target.value)), ...(e.target.value ? { [fl.key]: e.target.value } : {}) })}>
                    <option value="">Not in this file</option>
                    {file.headers.map((h) => <option key={h} value={h}>{h}</option>)}
                  </Select>
                </label>
              ))}
            </div>
            {extras.length > 0 && (
              <div className="mt-4 flex flex-wrap items-start gap-3 rounded-xl border border-line px-4 py-3">
                <Toggle checked={keepExtras} onChange={invalidate(setKeepExtras)} label="Keep other columns" />
                <p className="min-w-0 flex-1 text-[13px] text-ink-2">
                  {keepExtras ? "Kept on each lead under Other details: " : "Not imported: "}<span className="text-ink">{extras.join(", ")}</span>
                </p>
              </div>
            )}
          </section>

          <section className="grid gap-5 lg:grid-cols-2">
            <div>
              <h3 className="mb-1 text-sm font-semibold">Dates in this file</h3>
              <Select value={dateOrder} onChange={(e) => invalidate(setDateOrder)(e.target.value as DateOrder)} aria-label="Date order">
                <option value="dmy">Day / Month / Year (14/12/2026)</option>
                <option value="mdy">Month / Day / Year (12/14/2026)</option>
              </Select>
              <p className={cx("mt-1.5 text-xs", detected?.conflict ? "text-warn" : "text-ink-3")}>
                {detected?.conflict ? "This file mixes both orders. Check a few leads after importing."
                  : detected?.order ? `Worked out from “${detected.example}”.` : "Every date could be read either way, so this uses your usual order. Check it."}
              </p>
            </div>
            <div>
              <h3 className="mb-1 text-sm font-semibold">Leads that are already in Zentra</h3>
              <Select value={existing} onChange={(e) => invalidate(setExisting)(e.target.value as "update" | "skip")} aria-label="Existing leads">
                <option value="update">Update them with this file</option>
                <option value="skip">Leave them as they are</option>
              </Select>
              <p className="mt-1.5 text-xs text-ink-3">Matched by record ID, Meta lead ID, email or mobile. Empty cells never wipe what&apos;s already saved.</p>
            </div>
          </section>

          {ownerNames.length > 0 && (
            <section>
              <h3 className="mb-1 text-sm font-semibold">Owners</h3>
              <p className="mb-3 text-[13px] text-ink-2">Who each owner in the file is in Zentra. New employees are added without sign-in; switch it on later in Employees.</p>
              <div className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
                {ownerNames.map((n) => (
                  <label key={n} className="grid grid-cols-[130px_1fr] items-center gap-3">
                    <span className="truncate text-[13px]">{n} <span className="text-ink-3">· {file.rows.filter((r) => (r[map.owner] ?? "").trim() === n).length}</span></span>
                    <Select value={owners[n] ?? ""} onChange={(e) => invalidate(setOwners)({ ...owners, [n]: e.target.value })}>
                      {canAddEmployees && <option value="__new">Add “{n}” as a new employee</option>}
                      <option value="">No owner</option>
                      {team.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                    </Select>
                  </label>
                ))}
              </div>
            </section>
          )}

          {damaged > 0 && (
            <p className="flex items-start gap-2 rounded-xl bg-amber-50 px-4 py-3 text-[13px] text-amber-900 dark:bg-amber-400/10 dark:text-amber-200">
              <AlertTriangle size={16} className="mt-0.5 shrink-0" />
              {damaged} mobile number{damaged === 1 ? " was" : "s were"} saved by Excel as numbers like 6.28137E+12, so the digits are lost. Those leads are imported without a mobile and listed below so you can fix them. Exporting straight from Bigin and uploading without opening the file in Excel avoids this.
            </p>
          )}

          {!done && (
            <div className="flex flex-wrap items-center gap-3 border-t border-line pt-5">
              {!check ? (
                <Button variant="primary" onClick={runCheck} disabled={!!busy || !hasIdentity}>{busy === "checking" ? "Checking…" : "Check file"}</Button>
              ) : (
                <Button variant="primary" onClick={runImport} disabled={!!busy || check.created + check.updated === 0}>
                  {busy === "importing" ? `Importing… ${progress} of ${file.rows.length}` : `Import — add ${check.created}${check.updated ? `, update ${check.updated}` : ""}`}
                </Button>
              )}
              <span className="text-xs text-ink-3">{!hasIdentity ? "Match a name, mobile or email column first." : check ? "Nothing has been saved yet." : "Checking saves nothing; it shows what will happen."}</span>
            </div>
          )}

          {(check || done) && <Summary r={(done ?? check)!} final={!!done} />}
        </div>
      )}
    </Panel>
  );
}

function Summary({ r, final }: { r: ImportResult; final: boolean }) {
  const stats: [string, number][] = [[final ? "Added" : "Will add", r.created], [final ? "Updated" : "Will update", r.updated], ["Already up to date", r.unchanged], ["Skipped", r.skipped]];
  return (
    <section className={cx("rounded-xl border px-4 py-4", final ? "border-emerald-300 bg-emerald-50/60 dark:border-emerald-500/30 dark:bg-emerald-500/5" : "border-line")}>
      <div className="mb-3 flex items-center gap-2">
        {final && <CheckCircle2 size={18} className="text-emerald-600" />}
        <h3 className="text-sm font-semibold">{final ? "Import finished" : "What will happen"}</h3>
        {final && <Link href="/contacts" className="ml-auto text-[13px] font-medium text-brand hover:underline">Open leads</Link>}
      </div>
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {stats.map(([label, n]) => (
          <div key={label} className="rounded-lg bg-surface px-3 py-2 ring-1 ring-line">
            <dt className="text-xs text-ink-3">{label}</dt><dd className="text-xl font-semibold tnum">{n}</dd>
          </div>
        ))}
      </dl>
      {r.newEmployees.length > 0 && <p className="mt-3 text-[13px] text-ink-2">{final ? "Added" : "Will add"} {r.newEmployees.length === 1 ? "employee" : "employees"} without sign-in: <span className="text-ink">{r.newEmployees.join(", ")}</span></p>}
      {r.problems.length > 0 && (
        <div className="mt-4">
          <p className="mb-2 text-[13px] font-medium">{r.problems.length} {r.problems.length === 1 ? "thing" : "things"} to look at</p>
          <div className="max-h-72 overflow-auto rounded-lg ring-1 ring-line">
            <table className="w-full text-[13px]">
              <thead className="sticky top-0 bg-surface-2 text-left text-xs text-ink-2"><tr><th className="px-3 py-1.5 font-medium">Row</th><th className="px-3 py-1.5 font-medium">Lead</th><th className="px-3 py-1.5 font-medium">What happened</th></tr></thead>
              <tbody>
                {r.problems.map((p, i) => (
                  <tr key={i} className="border-t border-line bg-surface align-top">
                    <td className="px-3 py-1.5 tnum text-ink-3">{p.line}</td><td className="whitespace-nowrap px-3 py-1.5">{p.name}</td><td className="px-3 py-1.5 text-ink-2">{p.message}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}
