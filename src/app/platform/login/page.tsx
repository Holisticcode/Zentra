"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";

export default function PlatformLogin() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setError("");
    const res = await fetch("/api/platform/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password }) });
    setBusy(false);
    if (res.ok) router.push("/platform"); else setError((await res.json().catch(() => ({}))).error ?? "Sign-in failed");
  };
  const field = "h-11 w-full rounded-xl border border-line bg-surface px-3.5 text-[15px] outline-none focus:border-[#5B47E0] focus:ring-3 focus:ring-[#5B47E0]/15";
  return (
    <main className="grid min-h-dvh place-items-center bg-[linear-gradient(140deg,#4338CA_0%,#5B47E0_35%,#7C3AED_65%,#C0398C_100%)] p-4">
      <form onSubmit={submit} className="w-full max-w-[380px] rounded-[26px] bg-surface p-8 shadow-[0_30px_80px_-20px_rgb(30_20_80/0.55)]">
        <p className="flex items-baseline gap-2"><span className="text-[22px] font-bold tracking-tight">Zentra</span><span className="text-[12px] font-semibold uppercase tracking-[0.2em] text-[#5B47E0]">Platform</span></p>
        <h1 className="mt-5 text-xl font-semibold tracking-tight">Platform sign-in</h1>
        <p className="mb-5 mt-1 text-sm text-ink-2">For people who manage company licences. Company teams sign in at <a href="/login" className="text-[#5B47E0] underline-offset-2 hover:underline">/login</a>.</p>
        <label className="mb-1.5 block text-[13px] font-medium" htmlFor="email">Email</label>
        <input id="email" type="email" autoComplete="username" autoFocus value={email} onChange={(e) => setEmail(e.target.value)} className={field} />
        <label className="mb-1.5 mt-3 block text-[13px] font-medium" htmlFor="password">Password</label>
        <input id="password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} className={field} />
        {error && <p className="mt-3 text-sm text-danger">{error}</p>}
        <button disabled={busy || !email || !password} className="mt-6 h-11 w-full rounded-full bg-gradient-to-r from-[#3E5C86] to-[#5B47E0] text-[15px] font-semibold text-white disabled:opacity-50">{busy ? "Signing in…" : "Sign in"}</button>
      </form>
    </main>
  );
}
