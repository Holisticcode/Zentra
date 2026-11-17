"use client";
import { useState } from "react";
import { Button, Input, Label, Modal, api, useToast } from "./ui";

/** Change your own password (used by company users and platform admins). */
export function PasswordModal({ open, onClose, endpoint = "/api/auth/password" }: { open: boolean; onClose: () => void; endpoint?: string }) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [again, setAgain] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const close = () => { setCurrent(""); setNext(""); setAgain(""); setError(""); onClose(); };
  const save = async () => {
    if (next !== again) return setError("The new passwords don't match.");
    setBusy(true); setError("");
    try {
      await api(endpoint, { method: "POST", json: { current, next } });
      toast("Password changed. Other devices are signed out.");
      close();
    } catch (e) { setError((e as Error).message); }
    setBusy(false);
  };
  return (
    <Modal open={open} onClose={close} title="Change password" width={420}
      footer={<><Button onClick={close}>Cancel</Button><Button variant="primary" disabled={busy || !current || next.length < 10 || !again} onClick={save}>{busy ? "Saving…" : "Change password"}</Button></>}>
      <form className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); save(); }}>
        <div><Label>Current password</Label><Input type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} autoFocus /></div>
        <div><Label hint="At least 10 characters">New password</Label><Input type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} /></div>
        <div><Label>New password again</Label><Input type="password" autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} /></div>
        {error && <p className="text-sm text-danger">{error}</p>}
        <button hidden />
      </form>
    </Modal>
  );
}
