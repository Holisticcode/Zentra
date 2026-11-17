"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { KeyRound, Plus } from "lucide-react";
import { Button, Input, Label, Modal, Toggle, api, useToast } from "@/components/ui";
import { OneTimeSecret } from "@/components/OneTimeSecret";
import { PageTitle, Panel, PillButton, ago } from "../../kit";

type Admin = { id: string; name: string; email: string; active: boolean; lastLoginAt: string | null; createdAt: string };
type Secret = { who: string; email: string; password: string };

export function AdminsView({ admins, meId }: { admins: Admin[]; meId: string }) {
  const [adding, setAdding] = useState(false);
  const [secret, setSecret] = useState<Secret | null>(null);
  const router = useRouter();
  const toast = useToast();
  const patch = async (a: Admin, body: Record<string, unknown>) => {
    try {
      const r = await api<{ password?: string }>(`/api/platform/admins/${a.id}`, { method: "PATCH", json: body });
      if (r.password) setSecret({ who: a.name, email: a.email, password: r.password }); else toast("Saved");
      router.refresh();
    } catch (e) { toast((e as Error).message, "error"); }
  };
  return (
    <div className="flex flex-col gap-7">
      <PageTitle title="Platform admins" sub="People who can create licences and see every company on this server."
        action={<PillButton onClick={() => setAdding(true)}><Plus size={18} strokeWidth={2.5} /> Add admin</PillButton>} />
      <Panel>
        <ul className="divide-y divide-line">
          {admins.map((a) => (
            <li key={a.id} className="flex flex-wrap items-center gap-4 px-6 py-4">
              <div className="min-w-0 flex-1">
                <p className="font-semibold">{a.name}{a.id === meId && <span className="ml-2 text-sm font-normal text-ink-3">(you)</span>}</p>
                <p className="text-sm text-ink-2">{a.email} · {a.lastLoginAt ? `last signed in ${ago(a.lastLoginAt).toLowerCase()}` : "hasn't signed in yet"}</p>
              </div>
              <label className="flex items-center gap-2 text-sm text-ink-2">
                <Toggle checked={a.active} onChange={(v) => a.id !== meId && patch(a, { active: v })} label={`${a.name} has access`} /> Access
              </label>
              {a.id !== meId && (
                <Button variant="ghost" size="sm" icon={<KeyRound size={14} />}
                  onClick={() => confirm(`Make a new password for ${a.name}?`) && patch(a, { resetPassword: true })}>New password</Button>
              )}
            </li>
          ))}
        </ul>
      </Panel>
      <AddAdmin open={adding} onClose={() => setAdding(false)} onDone={(s) => { setAdding(false); setSecret(s); router.refresh(); }} />
      {secret && <OneTimeSecret open onClose={() => setSecret(null)} title={`Platform access for ${secret.who}`} who={secret.who} email={secret.email} password={secret.password} signInUrl={`${window.location.origin}/platform/login`} />}
    </div>
  );
}

function AddAdmin({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: (s: Secret) => void }) {
  const [name, setName] = useState(""); const [email, setEmail] = useState(""); const [error, setError] = useState("");
  const submit = async () => {
    setError("");
    try { const r = await api<Secret & { name: string }>("/api/platform/admins", { method: "POST", json: { name, email } }); onDone({ who: r.name, email: r.email, password: r.password }); setName(""); setEmail(""); }
    catch (e) { setError((e as Error).message); }
  };
  return (
    <Modal open={open} onClose={onClose} title="Add platform admin" width={440}
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" disabled={!name.trim() || !email.trim()} onClick={submit}>Add admin</Button></>}>
      <form className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); submit(); }}>
        <p className="text-sm text-ink-2">Platform admins can see every company, open workspaces as support and delete licences. Add only people you trust with all of it.</p>
        <div><Label>Name</Label><Input autoFocus value={name} onChange={(e) => setName(e.target.value)} /></div>
        <div><Label>Email</Label><Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} /></div>
        {error && <p className="text-sm text-danger">{error}</p>}
        <button hidden />
      </form>
    </Modal>
  );
}
