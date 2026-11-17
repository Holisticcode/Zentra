"use client";
import { useState } from "react";
import { Building2, Check, Plus } from "lucide-react";
import { Button, Input, Label, Select, api, useToast } from "@/components/ui";
import { useWorkspace } from "@/components/workspace";
import { Panel } from "./SettingsView";

const COUNTRIES = ["Australia", "India", "New Zealand", "United Kingdom", "United States", "Canada", "Singapore", "United Arab Emirates"];

/** Owners create more companies here. Each one is completely separate; switch between them from the sidebar. */
export function CompaniesTab() {
  const ws = useWorkspace();
  const toast = useToast();
  const [f, setF] = useState({ name: "", country: "Australia" });
  const [busy, setBusy] = useState(false);
  const [made, setMade] = useState<{ id: number; name: string } | null>(null);
  const create = async () => {
    setBusy(true);
    try { const r = await api<{ id: number; name: string }>("/api/companies", { method: "POST", json: f }); setMade(r); setF({ name: "", country: f.country }); toast(`${r.name} created`); }
    catch (e) { toast((e as Error).message, "error"); }
    setBusy(false);
  };
  const open = async (id: number) => {
    try { await api("/api/auth/switch", { method: "POST", json: { tenantId: id } }); window.location.href = "/settings?tab=workspace"; }
    catch (e) { toast((e as Error).message, "error"); }
  };
  return (
    <Panel title="Companies" sub="Your companies, and a new one when you need it. Each company has its own employees, leads, messages, files and settings — nothing is shared between them. You switch between them from the company card at the top of the sidebar.">
      <ul className="mb-6 divide-y divide-line rounded-xl border border-line">
        {ws.companies.map((c) => (
          <li key={c.id} className="flex items-center gap-3 px-4 py-3">
            <span className="grid size-9 place-items-center rounded-lg bg-brand-soft text-brand-ink"><Building2 size={17} /></span>
            <div className="min-w-0 flex-1"><p className="truncate font-medium">{c.name}</p><p className="text-[12.5px] text-ink-3">{c.role}{c.blocked ? " · licence not active" : ""}</p></div>
            {c.id === ws.tenantId ? <span className="inline-flex items-center gap-1 text-[13px] text-ink-2"><Check size={14} className="text-brand" />Open now</span>
              : !c.blocked && <Button size="sm" onClick={() => open(c.id)}>Open</Button>}
          </li>
        ))}
      </ul>
      <form onSubmit={(e) => { e.preventDefault(); create(); }} className="rounded-xl border border-line p-4">
        <h3 className="mb-3 flex items-center gap-2 text-[15px] font-semibold"><Plus size={16} />Create a company</h3>
        <div className="grid gap-3 sm:grid-cols-[1fr_220px]">
          <div><Label>Company name</Label><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="e.g. Holistic Interiors" /></div>
          <div><Label hint="sets currency, phone code and time zone">Country</Label><Select value={f.country} onChange={(e) => setF({ ...f, country: e.target.value })}>{COUNTRIES.map((c) => <option key={c}>{c}</option>)}</Select></div>
        </div>
        <p className="mt-3 text-[13px] text-ink-2">You&apos;ll be its owner and sign in with the same email and password. It gets the same plan, user limit and licence end date as {ws.companyName}. Add its employees, logo and colour after opening it.</p>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <Button variant="primary" disabled={!f.name.trim() || busy}>{busy ? "Creating…" : "Create company"}</Button>
          {made && <Button onClick={() => open(made.id)}>Open {made.name}</Button>}
        </div>
      </form>
    </Panel>
  );
}
