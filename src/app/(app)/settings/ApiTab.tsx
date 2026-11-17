"use client";
import { useEffect, useState } from "react";
import { Copy, KeyRound, Plus, Trash2 } from "lucide-react";
import { Button, Input, Modal, api, useToast } from "@/components/ui";
import { useFmt } from "@/components/workspace";
import { Panel } from "./SettingsView";

type Key = { id: string; name: string; prefix: string; lastUsedAt: string | null; createdAt: string };

const EXAMPLES = (base: string) => [
  {
    title: "Calls from a dialler or AI calling agent",
    body: "Send each finished call. The lead is matched by phone number and the agent by email; the lead's call attempts and timeline update automatically. Re-sending the same externalId updates the call.",
    code: `curl -X POST ${base}/api/v1/calls \\
  -H "x-api-key: YOUR_KEY" -H "Content-Type: application/json" \\
  -d '{"phone":"+61400123456","agentEmail":"swati@company.com","direction":"outbound",
       "startedAt":"2026-11-11T10:30:00+11:00","durationSec":184,"outcome":"Interested",
       "recordingUrl":"https://…","summary":"Wants weekend batch","provider":"exotel","externalId":"CA123"}'`,
  },
  {
    title: "Revenue / payments",
    body: "Send payments from your billing or student system. Matched to the lead by email or phone; counts towards Revenue on the dashboard and forecasts. Re-sending the same reference updates it.",
    code: `curl -X POST ${base}/api/v1/revenue \\
  -H "x-api-key: YOUR_KEY" -H "Content-Type: application/json" \\
  -d '{"amount":1450,"currency":"AUD","receivedOn":"2026-11-11","reference":"INV-1042","email":"student@example.com"}'`,
  },
  {
    title: "Leads from a website form",
    body: "Creates a lead (or logs a repeat enquiry on an existing one) and assigns it like Meta and Google leads.",
    code: `curl -X POST ${base}/api/v1/leads \\
  -H "x-api-key: YOUR_KEY" -H "Content-Type: application/json" \\
  -d '{"fullName":"Ram Lal","phone":"0400123456","email":"ram@example.com","course":"Cert III","campaign":"Website"}'`,
  },
  {
    title: "Look up a lead",
    body: "For screen-pops or AI agents that need context before a call.",
    code: `curl "${base}/api/v1/contacts?phone=0400123456" -H "x-api-key: YOUR_KEY"`,
  },
];

export function ApiTab() {
  const [keys, setKeys] = useState<Key[] | null>(null);
  const [name, setName] = useState("");
  const [fresh, setFresh] = useState<string | null>(null);
  const toast = useToast();
  const fmt = useFmt();
  const [base, setBase] = useState("https://your-zentra-address");
  useEffect(() => setBase(window.location.origin), []);
  const load = () => api<Key[]>("/api/config/api-keys").then(setKeys).catch(() => setKeys([]));
  useEffect(() => { load(); }, []);
  const create = async () => {
    try { const r = await api<{ key: string }>("/api/config/api-keys", { method: "POST", json: { name } }); setFresh(r.key); setName(""); load(); }
    catch (e) { toast((e as Error).message, "error"); }
  };
  const revoke = async (k: Key) => {
    if (!confirm(`Revoke “${k.name}”? Anything using it stops working immediately.`)) return;
    await api(`/api/config/api-keys?id=${k.id}`, { method: "DELETE" }); load();
  };
  const copy = (v: string) => { navigator.clipboard?.writeText(v); toast("Copied"); };

  return (
    <div className="flex flex-col gap-5">
      <Panel title="API keys" sub="Let other systems — telephony, AI calling agents, billing, your website — send calls, payments and leads into this workspace. Each key only reaches this company's data.">
        <ul className="mb-4 divide-y divide-line rounded-xl border border-line">
          {keys?.map((k) => (
            <li key={k.id} className="flex items-center gap-3 px-4 py-2.5">
              <KeyRound size={16} className="text-ink-3" />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium">{k.name}</p>
                <p className="text-xs text-ink-3"><code>{k.prefix}_…</code> · created {fmt.date(k.createdAt)} · {k.lastUsedAt ? `last used ${fmt.dateTime(k.lastUsedAt)}` : "not used yet"}</p>
              </div>
              <Button variant="ghost" size="sm" icon={<Trash2 size={14} />} onClick={() => revoke(k)}>Revoke</Button>
            </li>
          ))}
          {keys?.length === 0 && <li className="px-4 py-6 text-center text-sm text-ink-2">No keys yet.</li>}
        </ul>
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); create(); }}>
          <Input placeholder="Name it after the system, e.g. Exotel" value={name} onChange={(e) => setName(e.target.value)} className="sm:w-80" />
          <Button variant="primary" icon={<Plus size={15} />} disabled={!name.trim()}>Create key</Button>
        </form>
      </Panel>
      <Panel title="What you can send" sub="Send the key in the x-api-key header. Times are ISO 8601; amounts are numbers.">
        <div className="flex flex-col gap-5">
          {EXAMPLES(base).map((x) => (
            <div key={x.title}>
              <p className="text-sm font-semibold">{x.title}</p>
              <p className="mb-2 text-[13px] text-ink-2">{x.body}</p>
              <div className="relative">
                <pre className="overflow-x-auto rounded-lg bg-surface-2 p-3 pr-10 text-[12px] leading-relaxed">{x.code}</pre>
                <button onClick={() => copy(x.code)} aria-label="Copy" className="absolute right-2 top-2 rounded p-1 text-ink-3 hover:text-ink"><Copy size={14} /></button>
              </div>
            </div>
          ))}
        </div>
      </Panel>
      <Modal open={!!fresh} onClose={() => setFresh(null)} title="Your new API key" width={520} footer={<Button variant="primary" onClick={() => setFresh(null)}>Done</Button>}>
        <p className="mb-3 text-sm text-ink-2">Copy it now — it&apos;s shown only once. If it&apos;s lost, revoke it and create another.</p>
        <div className="flex items-center gap-2 rounded-lg bg-surface-2 p-3">
          <code className="min-w-0 flex-1 break-all text-[13px]">{fresh}</code>
          <button onClick={() => fresh && copy(fresh)} aria-label="Copy key" className="text-ink-3 hover:text-ink"><Copy size={15} /></button>
        </div>
      </Modal>
    </div>
  );
}
