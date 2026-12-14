"use client";
import { useState } from "react";
import { Download, FileUp } from "lucide-react";
import Link from "next/link";
import { Button, Input, Label, Select, api, cx, useToast } from "@/components/ui";
import { Panel } from "./SettingsView";

type Field = { key: string; label: string; required?: boolean; hint?: string };
const TYPES: Record<string, { label: string; fields: Field[] }> = {
  employees: { label: "Employees", fields: [
    { key: "name", label: "Name", required: true }, { key: "email", label: "Email" }, { key: "phone", label: "Phone" }, { key: "employeeCode", label: "Employee code" },
    { key: "designation", label: "Designation" }, { key: "department", label: "Department" }, { key: "shift", label: "Shift" },
    { key: "manager", label: "Reports to", hint: "name or email" }, { key: "role", label: "Role" }, { key: "joinedOn", label: "Joined on" },
  ] },
  tasks: { label: "Tasks", fields: [
    { key: "title", label: "Task", required: true }, { key: "description", label: "Description" }, { key: "project", label: "Project" },
    { key: "assignees", label: "Assignees", hint: "names or emails, ; between" }, { key: "status", label: "Status" }, { key: "priority", label: "Priority" },
    { key: "startDate", label: "Start date" }, { key: "dueDate", label: "Due date" },
  ] },
  master: { label: "Master data", fields: [{ key: "kind", label: "List", required: true, hint: "department, designation, shift, lead_source, course, task_type, lead_outcome" }, { key: "name", label: "Name", required: true }] },
  revenue: { label: "Revenue / payments", fields: [
    { key: "amount", label: "Amount", required: true }, { key: "receivedOn", label: "Date" }, { key: "reference", label: "Reference / invoice" },
    { key: "email", label: "Lead email" }, { key: "phone", label: "Lead mobile" }, { key: "note", label: "Note" },
  ] },
};
const EXPORTS = [
  { type: "contacts", label: "Leads", dated: true }, { type: "tasks", label: "Tasks" }, { type: "calls", label: "Calls", dated: true },
  { type: "attendance", label: "Attendance", dated: true }, { type: "revenue", label: "Revenue", dated: true },
  { type: "employees", label: "Employees" }, { type: "master", label: "Master data" },
];
const norm = (s: string) => s.toLowerCase().replace(/[^a-z]/g, "");

export function DataTab({ canImport }: { canImport: boolean }) {
  const [exp, setExp] = useState({ type: "contacts", format: "xlsx", from: "", to: "" });
  const [type, setType] = useState("employees");
  const [parsed, setParsed] = useState<{ headers: string[]; rows: Record<string, string>[] } | null>(null);
  const [map, setMap] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ created: number; skipped: number; errors: string[] } | null>(null);
  const toast = useToast();
  const t = TYPES[type];
  const dated = EXPORTS.find((e) => e.type === exp.type)?.dated;

  const upload = async (file: File) => {
    setBusy(true); setResult(null);
    try {
      const fd = new FormData(); fd.append("file", file);
      const p = await api<{ headers: string[]; rows: Record<string, string>[] }>("/api/data/parse", { method: "POST", body: fd });
      setParsed(p);
      const auto: Record<string, string> = {};
      for (const f of t.fields) {
        const h = p.headers.find((x) => norm(x) === norm(f.label) || norm(x) === norm(f.key)) ?? p.headers.find((x) => norm(x).includes(norm(f.label)) || norm(f.label).includes(norm(x)));
        if (h) auto[f.key] = h;
      }
      setMap(auto);
    } catch (e) { toast((e as Error).message, "error"); }
    setBusy(false);
  };
  const run = async () => {
    if (!parsed) return;
    setBusy(true);
    try {
      const rows = parsed.rows.map((r) => Object.fromEntries(t.fields.map((f) => [f.key, map[f.key] ? r[map[f.key]] ?? "" : ""])));
      const res = await api<{ created: number; skipped: number; errors: string[] }>("/api/data/import", { method: "POST", json: { type, rows } });
      setResult(res); setParsed(null);
      toast(`Imported ${res.created}`);
    } catch (e) { toast((e as Error).message, "error"); }
    setBusy(false);
  };
  const template = () => {
    const csv = t.fields.map((f) => f.label).join(",") + "\n";
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    a.download = `zentra-${type}-template.csv`; a.click();
  };
  const exportUrl = `/api/data/export?${new URLSearchParams({ type: exp.type, format: exp.format, ...(dated && exp.from ? { from: exp.from } : {}), ...(dated && exp.to ? { to: exp.to } : {}) })}`;

  return (
    <div className="flex flex-col gap-5">
      <Panel title="Download data" sub="Excel or CSV. Leads, calls and tasks follow your role's access.">
        <div className="flex flex-wrap items-end gap-3">
          <div><Label>What</Label>
            <Select value={exp.type} onChange={(e) => setExp({ ...exp, type: e.target.value })} className="!w-44">
              {EXPORTS.map((x) => <option key={x.type} value={x.type}>{x.label}</option>)}
            </Select></div>
          {dated && <>
            <div><Label hint="optional">From</Label><Input type="date" value={exp.from} onChange={(e) => setExp({ ...exp, from: e.target.value })} className="!w-40" /></div>
            <div><Label hint="optional">To</Label><Input type="date" value={exp.to} onChange={(e) => setExp({ ...exp, to: e.target.value })} className="!w-40" /></div>
          </>}
          <div><Label>Format</Label>
            <Select value={exp.format} onChange={(e) => setExp({ ...exp, format: e.target.value })} className="!w-28"><option value="xlsx">Excel</option><option value="csv">CSV</option></Select></div>
          <a href={exportUrl} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-brand px-3.5 text-sm font-medium text-white hover:brightness-110"><Download size={15} /> Download</a>
        </div>
      </Panel>

      {canImport && (
        <Panel title="Upload data" sub={<>Bring in employees, tasks, master data or payments from a spreadsheet. For leads (including Bigin exports) use <Link href="/settings?tab=import" className="text-brand underline-offset-2 hover:underline">Lead import</Link>.</>}>
          <div className="mb-4 flex flex-wrap items-end gap-3">
            <div><Label>What you&apos;re uploading</Label>
              <Select value={type} onChange={(e) => { setType(e.target.value); setParsed(null); setResult(null); }} className="!w-52">
                {Object.entries(TYPES).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
              </Select></div>
            <Button icon={<Download size={14} />} onClick={template}>Template</Button>
          </div>
          {!parsed && (
            <label className={cx("flex cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-dashed border-line px-6 py-10 text-center hover:border-brand", busy && "opacity-60")}>
              <FileUp size={26} className="text-ink-3" />
              <span className="text-sm font-medium">{busy ? "Reading…" : "Choose a .xlsx or .csv file"}</span>
              <span className="text-xs text-ink-3">First row = column names. Up to 10,000 rows.</span>
              <input type="file" accept=".csv,.xlsx" className="sr-only" onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
            </label>
          )}
          {parsed && (
            <div>
              <p className="mb-3 text-sm text-ink-2">{parsed.rows.length} rows found. Match each Zentra field to a column in your file.</p>
              <div className="grid gap-3 sm:grid-cols-2">
                {t.fields.map((f) => (
                  <div key={f.key}><Label hint={f.hint}>{f.label}{f.required && " *"}</Label>
                    <Select value={map[f.key] ?? ""} onChange={(e) => setMap({ ...map, [f.key]: e.target.value })}>
                      <option value="">— not in file —</option>
                      {parsed.headers.map((h) => <option key={h} value={h}>{h}</option>)}
                    </Select></div>
                ))}
              </div>
              {parsed.rows[0] && (
                <p className="mt-3 truncate text-xs text-ink-3">First row: {t.fields.filter((f) => map[f.key]).map((f) => `${f.label}: ${parsed.rows[0][map[f.key]] || "—"}`).join(" · ")}</p>
              )}
              <div className="mt-4 flex gap-2">
                <Button onClick={() => setParsed(null)}>Cancel</Button>
                <Button variant="primary" disabled={busy || t.fields.some((f) => f.required && !map[f.key])} onClick={run}>{busy ? "Importing…" : `Import ${parsed.rows.length} rows`}</Button>
              </div>
            </div>
          )}
          {result && (
            <div className="mt-4 rounded-xl bg-surface-2 p-4 text-sm">
              <p><strong>{result.created}</strong> added{result.skipped ? `, ${result.skipped} skipped (already there or incomplete)` : ""}.</p>
              {result.errors.length > 0 && <ul className="mt-2 list-disc pl-5 text-xs text-ink-2">{result.errors.map((e) => <li key={e}>{e}</li>)}</ul>}
              {type === "employees" && result.created > 0 && <p className="mt-2 text-xs text-ink-2">Imported employees don&apos;t have sign-in yet — switch it on in Employees to create their passwords.</p>}
            </div>
          )}
        </Panel>
      )}
    </div>
  );
}
