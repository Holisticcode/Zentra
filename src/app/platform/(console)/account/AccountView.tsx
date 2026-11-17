"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button, Input, Label, api, useToast } from "@/components/ui";
import { PasswordModal } from "@/components/PasswordModal";
import { PageTitle, Panel } from "../../kit";

export function AccountView({ me }: { me: { name: string; email: string } }) {
  const [name, setName] = useState(me.name);
  const [pw, setPw] = useState(false);
  const router = useRouter();
  const toast = useToast();
  const save = async () => {
    try { await api("/api/platform/account", { method: "PATCH", json: { name } }); toast("Saved"); router.refresh(); }
    catch (e) { toast((e as Error).message, "error"); }
  };
  return (
    <div className="flex max-w-2xl flex-col gap-7">
      <PageTitle title="My account" sub="Your platform sign-in." />
      <Panel title="Profile">
        <form className="grid gap-4 p-5" onSubmit={(e) => { e.preventDefault(); save(); }}>
          <div><Label>Name</Label><Input value={name} onChange={(e) => setName(e.target.value)} /></div>
          <div><Label hint="Ask another platform admin to change it">Email</Label><Input value={me.email} disabled /></div>
          <div><Button variant="primary" disabled={!name.trim() || name === me.name}>Save</Button></div>
        </form>
      </Panel>
      <Panel title="Password" sub="Changing it signs you out on other devices.">
        <div className="p-5"><Button onClick={() => setPw(true)}>Change password</Button></div>
      </Panel>
      <PasswordModal open={pw} onClose={() => setPw(false)} endpoint="/api/platform/account/password" />
    </div>
  );
}
