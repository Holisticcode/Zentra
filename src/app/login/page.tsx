"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { ZentraLogo } from "@/components/ZentraMark";

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [pay, setPay] = useState("");
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setError("");
    const res = await fetch("/api/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password }) });
    setBusy(false);
    if (res.ok) router.push("/home"); else {
      const j = await res.json().catch(() => ({}));
      setPay(j.pay || "");
      setError(j.pay ? String(j.error).replace(": " + j.pay, ".") : j.error ?? "Sign-in failed");
    }
  };
  const field = "h-10 w-full rounded-lg border border-line bg-surface px-3 text-sm outline-none focus:border-brand focus:ring-3 focus:ring-brand/15";
  return (
    <main className="flex min-h-dvh items-center justify-center p-4">
      <form onSubmit={submit} className="w-full max-w-sm rounded-2xl border border-line bg-surface p-7 shadow-pop">
        <ZentraLogo size={40} className="mb-5" />
        <h1 className="text-xl font-semibold tracking-tight">Sign in to Zentra</h1>
        <p className="mb-5 mt-1 text-sm text-ink-2">Use the email your workspace admin added you with.</p>
        <label className="mb-1.5 block text-[13px] font-medium" htmlFor="email">Email</label>
        <input id="email" type="email" autoComplete="username" autoFocus value={email} onChange={(e) => setEmail(e.target.value)} className={field} />
        <label className="mb-1.5 mt-3 block text-[13px] font-medium" htmlFor="password">Password</label>
        <input id="password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} className={field} />
        {error && <p className="mt-3 text-sm text-danger">{error}</p>}
        {error && pay && <a href={pay} className="mt-3 block rounded-md bg-amber-400 px-4 py-2 text-center text-sm font-semibold text-amber-950 hover:bg-amber-300">Pay now</a>}
        <button disabled={busy || !email || !password} className="mt-5 h-10 w-full rounded-lg bg-brand text-sm font-semibold text-white disabled:opacity-50">{busy ? "Signing in…" : "Sign in"}</button>
        <p className="mt-4 text-center text-xs text-ink-3">Forgot your password? Ask your workspace admin for a new one.</p>
      </form>
    </main>
  );
}
