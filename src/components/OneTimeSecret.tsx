"use client";
import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { Button, Modal } from "./ui";

/** Shows a freshly generated password once, with copy buttons. It isn't stored anywhere readable. */
export function OneTimeSecret({ open, onClose, title, who, email, password, signInUrl, note }: {
  open: boolean; onClose: () => void; title: string; who: string; email?: string | null; password: string; signInUrl: string;
  /** Replaces "shown only now" where the password can be seen again (platform console). */
  note?: string;
}) {
  const [copied, setCopied] = useState("");
  const copy = (k: string, v: string) => { navigator.clipboard?.writeText(v); setCopied(k); setTimeout(() => setCopied(""), 1500); };
  const all = `Sign in to Zentra\n${signInUrl}\nEmail: ${email ?? ""}\nPassword: ${password}\n(Change it after signing in: click the key icon next to your name.)`;
  return (
    <Modal open={open} onClose={onClose} title={title} width={460}
      footer={<><Button icon={copied === "all" ? <Check size={14} /> : <Copy size={14} />} onClick={() => copy("all", all)}>Copy sign-in details</Button><Button variant="primary" onClick={onClose}>Done</Button></>}>
      <p className="text-sm text-ink-2">Send these to {who}. {note ?? <>The password is shown only now. If it&apos;s lost, reset it again.</>}</p>
      <dl className="mt-4 grid grid-cols-[90px_1fr] gap-y-2.5 rounded-xl bg-surface-2 p-4 text-sm">
        <dt className="text-ink-3">Sign in at</dt><dd className="break-all">{signInUrl}</dd>
        {email && (<><dt className="text-ink-3">Email</dt><dd className="break-all">{email}</dd></>)}
        <dt className="text-ink-3">Password</dt>
        <dd className="flex items-center gap-2">
          <code className="rounded-md bg-surface px-2 py-1 font-mono text-[15px] tracking-wide ring-1 ring-line">{password}</code>
          <button className="text-ink-3 hover:text-ink" aria-label="Copy password" onClick={() => copy("pw", password)}>{copied === "pw" ? <Check size={15} /> : <Copy size={15} />}</button>
        </dd>
      </dl>
    </Modal>
  );
}
