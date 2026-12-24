"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import {
  BarChart3, CalendarRange, CircleDot, FolderKanban, ListTodo, Bell, CalendarClock, CalendarDays, Check, CheckSquare, ChevronsUpDown, Columns3, FileText, KeyRound, LayoutGrid, LifeBuoy, LineChart, LogOut, Mail,
  Megaphone, Menu, MessagesSquare, Moon, PanelLeftClose, PanelLeftOpen, Pause, Phone, Plus, Search, Settings2, Sun, Target, Users, UsersRound,
} from "lucide-react";
import { Avatar, Button, IconButton, StagePill, SourceMark, api, cx, hueFor, useOnChanged, useToast } from "./ui";
import { useContactPanel, useWorkspace } from "./workspace";
import { clearAllDrafts } from "./draft";
import { AddLeadModal } from "./AddLeadModal";
import { PasswordModal } from "./PasswordModal";
import { ZentraLogo, ZentraMark } from "./ZentraMark";
import type { ContactRow } from "@/lib/queries";

type Item = { href: string; label: string; icon: typeof LayoutGrid; perm: string; badge?: "due" | "messages"; admin?: boolean };
type Group = { label: string; tile: string; items: Item[] };
// Each area has its own tile colour so the sidebar scans quickly; the sidebar itself wears the company colour.
const GROUPS: Group[] = [
  { label: "Overview", tile: "#38BDF8", items: [
    { href: "/dashboard", label: "Dashboard", icon: LayoutGrid, perm: "dashboard" },
    { href: "/insights", label: "Insights", icon: LineChart, perm: "insights" },
    { href: "/forecasts", label: "Forecasts", icon: Target, perm: "forecasts" },
  ] },
  { label: "Sales", tile: "#FBBF24", items: [
    { href: "/pipeline", label: "Pipeline", icon: Columns3, perm: "pipeline" },
    { href: "/contacts", label: "Leads", icon: Users, perm: "leads" },
    { href: "/follow-ups", label: "Follow-ups", icon: CalendarClock, perm: "followups", badge: "due" },
    { href: "/campaigns", label: "Campaigns", icon: Megaphone, perm: "campaigns" },
    { href: "/calls", label: "Calls", icon: Phone, perm: "calls" },
    { href: "/email", label: "Email", icon: Mail, perm: "email" },
    { href: "/documents", label: "Documents", icon: FileText, perm: "documents" },
  ] },
  { label: "Work", tile: "#34D399", items: [
    { href: "/tasks", label: "Tasks", icon: CheckSquare, perm: "tasks" },
    { href: "/todo", label: "To-do list", icon: ListTodo, perm: "todo" },
    { href: "/planner", label: "Planner", icon: CalendarRange, perm: "planner" },
    { href: "/projects", label: "Projects", icon: FolderKanban, perm: "projects" },
    { href: "/issues", label: "Issues", icon: CircleDot, perm: "issues" },
    { href: "/calendar", label: "Calendar", icon: CalendarDays, perm: "calendar" },
    { href: "/messages", label: "Messages", icon: MessagesSquare, perm: "messages", badge: "messages" },
  ] },
  { label: "Team & setup", tile: "#C4B5FD", items: [
    { href: "/team", label: "Team dashboard", icon: UsersRound, perm: "team" },
    { href: "/reports", label: "Reports", icon: BarChart3, perm: "reports" },
    { href: "/settings", label: "Config", icon: Settings2, perm: "", admin: true },
  ] },
];
export const TAGLINE = "Holistic Lead tracking";
const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase() || "Z";

type Fresh = { id: string; title: string; body: string | null; link: string | null };

/** Heartbeat: keeps attendance (online/away) and pulls unread counts and new notifications. */
function usePresence(onFresh: (n: Fresh[]) => void) {
  const [counts, setCounts] = useState({ unreadMessages: 0, unreadNotifications: 0 });
  const [timer, setTimer] = useState<RunningTimer | null>(null);
  const lastInput = useRef(Date.now());
  const since = useRef(new Date().toISOString());
  const seen = useRef(new Set<string>());
  const beat = useCallback(async () => {
    const idle = document.hidden || Date.now() - lastInput.current > 5 * 60_000;
    try {
      const r = await api<{ unreadMessages: number; unreadNotifications: number; fresh: Fresh[]; now: string; timer: RunningTimer | null }>("/api/presence", { method: "POST", json: { state: idle ? "idle" : "active", since: since.current } });
      since.current = r.now;
      setTimer(r.timer ?? null);
      setCounts({ unreadMessages: r.unreadMessages, unreadNotifications: r.unreadNotifications });
      const fresh = r.fresh.filter((f) => !seen.current.has(f.id));
      fresh.forEach((f) => seen.current.add(f.id));
      if (fresh.length) onFresh(fresh);
    } catch {}
  }, [onFresh]);
  useEffect(() => {
    const mark = () => { const wasIdle = Date.now() - lastInput.current > 5 * 60_000; lastInput.current = Date.now(); if (wasIdle) beat(); };
    ["mousemove", "keydown", "click", "scroll", "touchstart"].forEach((e) => window.addEventListener(e, mark, { passive: true }));
    const vis = () => beat();
    document.addEventListener("visibilitychange", vis);
    beat();
    const t = setInterval(beat, 30_000);
    window.addEventListener("zentra:refresh-counts", vis);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", vis); window.removeEventListener("zentra:refresh-counts", vis); ["mousemove", "keydown", "click", "scroll", "touchstart"].forEach((e) => window.removeEventListener(e, mark)); };
  }, [beat]);
  return { counts, timer, refresh: beat };
}

type RunningTimer = { taskId: string; title: string; startedAt: string };

/** Your running task clock, on every page: opens the task, or pauses it. */
function TimerPill({ t, onChange }: { t: RunningTimer; onChange: () => void }) {
  const [, tick] = useState(0);
  useEffect(() => { const i = setInterval(() => tick((n) => n + 1), 1000); return () => clearInterval(i); }, []);
  const sec = Math.max(0, Math.floor((Date.now() - +new Date(t.startedAt)) / 1000));
  const clock = [Math.floor(sec / 3600), Math.floor((sec % 3600) / 60), sec % 60].map((x, i) => (i ? String(x).padStart(2, "0") : x)).join(":");
  const pause = async () => { try { await api(`/api/tasks/${t.taskId}/timer`, { method: "POST", json: { action: "stop" } }); } catch {} onChange(); };
  return (
    <span className="flex min-w-0 items-center rounded-full bg-emerald-500/12 pl-1 pr-1 ring-1 ring-emerald-500/40">
      <Link href={`/tasks?task=${t.taskId}`} title={`Working on “${t.title}”`} className="flex min-w-0 items-center gap-1.5 py-1 pl-1.5 pr-1 text-[13px] text-emerald-900 dark:text-emerald-200">
        <span className="relative flex size-2 shrink-0"><span className="absolute inline-flex size-full animate-ping rounded-full bg-emerald-500 opacity-60 motion-reduce:hidden" /><span className="relative inline-flex size-2 rounded-full bg-emerald-500" /></span>
        <span className="font-semibold tnum">{clock}</span>
        <span className="hidden max-w-40 truncate lg:inline">{t.title}</span>
      </Link>
      <button onClick={pause} aria-label={`Pause the clock on ${t.title}`} title="Pause" className="grid size-6 shrink-0 place-items-center rounded-full text-emerald-800 hover:bg-emerald-500/20 dark:text-emerald-200"><Pause size={12} /></button>
    </span>
  );
}

export function Shell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const ws = useWorkspace();
  const toast = useToast();
  const can = (p: string) => (ws.me.perms[p] ?? 0) >= 1;
  const [mobileNav, setMobileNav] = useState(false);
  const [adding, setAdding] = useState(false);
  const [due, setDue] = useState<number | null>(null);
  const [dark, setDark] = useState(false);
  const [pw, setPw] = useState(false);
  const [pinned, setPinnedState] = useState(true);
  useEffect(() => { try { setPinnedState(localStorage.getItem("zentra-side") !== "compact"); } catch {} }, []);
  const setPinned = (v: boolean) => { setPinnedState(v); try { localStorage.setItem("zentra-side", v ? "full" : "compact"); } catch {} };

  const onFresh = useCallback((list: Fresh[]) => {
    for (const n of list.slice(0, 3)) {
      toast(n.title);
      try {
        if (typeof Notification !== "undefined" && Notification.permission === "granted" && document.hidden) {
          const note = new Notification(n.title, { body: n.body ?? undefined, tag: n.id });
          note.onclick = () => { window.focus(); if (n.link) router.push(n.link); };
        }
      } catch {}
    }
  }, [toast, router]);
  const { counts, timer, refresh } = usePresence(onFresh);

  const loadDue = () => can("leads") && api<{ total: number }>("/api/contacts?followup=due&per=1").then((r) => setDue(r.total)).catch(() => {});
  useEffect(() => { loadDue(); setDark(document.documentElement.classList.contains("dark")); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useOnChanged(() => { loadDue(); });
  useEffect(() => setMobileNav(false), [pathname]);

  const toggleTheme = () => {
    const next = !dark;
    setDark(next);
    document.documentElement.classList.toggle("dark", next);
    try { localStorage.setItem("zentra-theme", next ? "dark" : "light"); } catch {}
  };

  const signOut = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    clearAllDrafts();   // unsent notes stay with the person, not the browser
    if (ws.me.support) window.location.href = "/platform"; else router.push("/login");
  };

  const visible = (i: Item) => (i.admin ? ws.me.isAdmin : can(i.perm));

  // Sidebar: white top with only the tagline (in script, company colour), fading into the company colour.
  const sidebar = (compact: boolean, mobile = false) => (
    <nav aria-label="Main" className="zentra-side flex h-full flex-col text-white">
      <div className={cx("zentra-side-top shrink-0", compact ? "h-16" : "px-5 pb-10 pt-4")}>
        {mobile && <Link href="/home" aria-label="Zentra home" className="mb-2 block"><ZentraLogo size={30} /></Link>}
        {!compact && <p className="zentra-script text-[27px] leading-[1.15] text-brand">{TAGLINE}</p>}
      </div>

      <CompanySwitcher compact={compact} />

      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-3 pb-4">
        {GROUPS.map((g) => {
          const items = g.items.filter(visible);
          if (!items.length) return null;
          return (
            <div key={g.label} className="mt-3 flex flex-col gap-0.5">
              {compact ? <span className="mx-auto mb-1 h-px w-6 bg-white/20" /> : <p className="px-2 pb-1.5 text-[10.5px] font-semibold tracking-[0.14em] text-white/55">{g.label.toUpperCase()}</p>}
              {items.map(({ href, label, icon: Icon, badge }) => {
                const active = pathname.startsWith(href);
                const n = badge === "due" ? due : badge === "messages" ? counts.unreadMessages : 0;
                return (
                  <Link key={href} href={href} title={compact ? label : undefined} aria-current={active ? "page" : undefined}
                    className={cx("group relative flex items-center gap-2.5 rounded-xl px-1.5 py-1 text-[14px] transition-colors",
                      compact && "justify-center", active ? "bg-white font-semibold text-[#172033] shadow-sm" : "text-white/85 hover:bg-white/10 hover:text-white")}>
                    <span className="grid size-7 shrink-0 place-items-center rounded-lg"
                      style={{ background: active ? `color-mix(in oklab, ${g.tile} 26%, white)` : `color-mix(in oklab, ${g.tile} 24%, transparent)`, color: active ? `color-mix(in oklab, ${g.tile} 45%, black)` : g.tile }}>
                      <Icon size={16} strokeWidth={2} />
                    </span>
                    {!compact && <span className="truncate">{label}</span>}
                    {n ? <span className={cx("rounded-full px-1.5 py-px text-[11px] font-semibold tnum", compact ? "absolute -right-0.5 -top-0.5" : "ml-auto", active ? "bg-brand text-white" : "bg-white text-brand-ink")}>{n}</span> : null}
                  </Link>
                );
              })}
            </div>
          );
        })}
      </div>
    </nav>
  );

  const wide = pinned ? 248 : 84;
  return (
    <div className="min-h-dvh bg-surface" style={{ ["--side" as string]: `${wide}px` }}>
      <aside className="fixed inset-y-0 left-0 z-30 hidden md:block" style={{ width: wide }}>{sidebar(!pinned)}</aside>
      {mobileNav && (
        <div className="fixed inset-0 z-50 bg-black/40 md:hidden" onClick={() => setMobileNav(false)}>
          <aside className="anim-pop h-full w-[270px]" onClick={(e) => e.stopPropagation()}>{sidebar(false, true)}</aside>
        </div>
      )}
      <div className="zentra-main flex min-h-dvh flex-col">
        {/* Top bar, right of the sidebar: Zentra name first, then search and your account. */}
        <header className="sticky top-0 z-20 bg-surface/95 backdrop-blur-md">
          <div className="flex h-16 items-center gap-3 px-3 md:px-5">
            <IconButton label="Open menu" className="md:hidden" onClick={() => setMobileNav(true)}><Menu size={18} /></IconButton>
            <span className="hidden md:block">
              <IconButton label={pinned ? "Collapse sidebar" : "Expand sidebar"} onClick={() => setPinned(!pinned)}>
                {pinned ? <PanelLeftClose size={17} /> : <PanelLeftOpen size={17} />}
              </IconButton>
            </span>
            <Link href="/home" aria-label="Zentra home" className="mr-2 shrink-0 md:mr-4">
              <span className="hidden sm:inline"><ZentraLogo size={34} /></span>
              <span className="sm:hidden"><ZentraMark size={30} /></span>
            </Link>
            {can("leads") ? <QuickSearch /> : <div className="flex-1" />}
            <div className="ml-auto flex min-w-0 items-center gap-2">
              {timer && <TimerPill t={timer} onChange={refresh} />}
              {can("leads") && (
                <Button variant="primary" icon={<Plus size={16} />} onClick={() => setAdding(true)}>
                  <span className="hidden sm:inline">Add lead</span>
                </Button>
              )}
              <NotificationBell unread={counts.unreadNotifications} onChange={refresh} />
              <ProfileMenu dark={dark} onTheme={toggleTheme} onPassword={() => setPw(true)} onSignOut={signOut} />
            </div>
          </div>
        </header>

        {/* The inner panel that holds every page. */}
        <div className="zentra-cage flex flex-1 flex-col overflow-hidden md:mb-3 md:mr-3 md:rounded-[22px]">
          {ws.me.support && (
            <div className="flex items-center gap-2 bg-amber-500 px-4 py-1.5 text-[13px] font-medium text-amber-950 md:px-6">
              <LifeBuoy size={15} /> Support session as {ws.me.support} — changes are made in {ws.companyName}&apos;s workspace.
              <button onClick={signOut} className="ml-auto underline underline-offset-2">Leave</button>
            </div>
          )}
          {ws.licence.payment !== "ok" && (
<div role="status" className={cx("flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2 text-[13.5px] font-medium md:px-6", ws.licence.payment === "due" ? "bg-amber-400 text-amber-950" : "bg-rose-600 text-white")}>
<span>
{ws.licence.payment === "due"
? "Your Zentra payment " + (ws.licence.daysLeft === 0 ? "is due today" : "is due in " + ws.licence.daysLeft + (ws.licence.daysLeft === 1 ? " day" : " days") + " (" + ws.licence.validUntil + ")") + ". Please make the payment to keep your services running."
: "Your payment time is over. Make the payment to continue the services. Zentra will stop in " + ws.licence.graceLeft + (ws.licence.graceLeft === 1 ? " day" : " days") + "."}
</span>
<a href={ws.licence.payUrl} target="_blank" rel="noopener noreferrer" className="rounded-full bg-white px-3 py-0.5 text-[13px] font-semibold text-slate-900 hover:bg-white">Pay now</a>
</div>
)}
          {(ws.me.isAdmin || ws.me.support) && ws.licence.status === "expiring" && ws.licence.payment === "ok" && (
            <div role="status" className="flex flex-wrap items-center gap-x-3 gap-y-1 bg-amber-400 px-4 py-2 text-[13.5px] font-medium text-amber-950 md:px-6">
              <span>Your Zentra licence ends in {ws.licence.daysLeft} {ws.licence.daysLeft === 1 ? "day" : "days"} ({ws.licence.validUntil}). Please make the payment to keep your services running.</span>
              <a href={ws.licence.payUrl} target="_blank" rel="noopener noreferrer" className="rounded-full bg-white px-3 py-0.5 text-[13px] font-semibold text-slate-900 hover:bg-white/90">Pay now</a>
            </div>
          )}
          <main className="flex-1 px-4 py-5 md:px-6 md:py-6">{children}</main>
        </div>
      </div>
      <AddLeadModal open={adding} onClose={() => setAdding(false)} />
      <PasswordModal open={pw} onClose={() => setPw(false)} />
    </div>
  );
}

/** The company open now; every other company this sign-in belongs to is one click away. */
function CompanySwitcher({ compact }: { compact: boolean }) {
  const ws = useWorkspace();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<number | null>(null);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", close); document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", esc); };
  }, [open]);
  const n = ws.companies.length;
  const many = n > 1;
  const go = async (id: number) => {
    if (id === ws.tenantId) { setOpen(false); return; }
    setBusy(id);
    try { await api("/api/auth/switch", { method: "POST", json: { tenantId: id } }); window.location.href = "/home"; }
    catch (e) { toast((e as Error).message, "error"); setBusy(null); }
  };
  const logo = ws.logoDataUrl
    // eslint-disable-next-line @next/next/no-img-element
    ? <img src={ws.logoDataUrl} alt="" className="size-full object-contain" />
    : <span className="text-[13px] font-bold text-brand-ink">{initials(ws.companyName)}</span>;
  return (
    <div ref={box} className={cx("relative -mt-5 mb-1 shrink-0", compact ? "px-2" : "px-3")}>
      <button onClick={() => many && setOpen((o) => !o)} aria-haspopup={many ? "listbox" : undefined} aria-expanded={many ? open : undefined}
        title={compact ? ws.companyName : undefined}
        className={cx("flex w-full items-center gap-2.5 rounded-2xl bg-white/12 p-2 text-left ring-1 ring-white/20 backdrop-blur", many ? "hover:bg-white/18" : "cursor-default", compact && "justify-center")}>
        <span className="grid size-9 shrink-0 place-items-center overflow-hidden rounded-xl bg-white p-1">{logo}</span>
        {!compact && (
          <>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[13.5px] font-semibold leading-tight">{ws.companyName}</span>
              <span className="block truncate text-[11.5px] leading-tight text-white/65">{ws.currency} · {n} {n === 1 ? "company" : "companies"}</span>
            </span>
            {many && <ChevronsUpDown size={15} className="shrink-0 text-white/70" />}
          </>
        )}
      </button>
      {open && (
        <div role="listbox" aria-label="Switch company" className={cx("anim-pop absolute z-50 mt-1.5 overflow-hidden rounded-xl border border-line bg-surface text-ink shadow-pop", compact ? "left-2 w-64" : "left-3 right-3")}>
          <p className="border-b border-line px-3 py-2 text-xs text-ink-3">Switch company. You&apos;ll only see the company you open.</p>
          <ul className="max-h-72 overflow-y-auto py-1">
            {ws.companies.map((c) => (
              <li key={c.id}>
                <button role="option" aria-selected={c.id === ws.tenantId} disabled={c.blocked || busy !== null} onClick={() => go(c.id)}
                  className="flex w-full items-center gap-2.5 px-3 py-2 text-left hover:bg-surface-2 disabled:opacity-50">
                  <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-brand-soft text-[11px] font-bold text-brand-ink">{initials(c.name)}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13.5px] font-medium">{c.name}</span>
                    <span className="block truncate text-[11.5px] text-ink-3">{c.blocked ? "Licence not active" : c.role}</span>
                  </span>
                  {busy === c.id ? <span className="text-xs text-ink-3">Opening…</span> : c.id === ws.tenantId && <Check size={15} className="text-brand" />}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

/** Round company logo, top right: who you are here, what you can open, and account actions. */
function ProfileMenu({ dark, onTheme, onPassword, onSignOut }: { dark: boolean; onTheme: () => void; onPassword: () => void; onSignOut: () => void }) {
  const ws = useWorkspace();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", close); document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", esc); };
  }, [open]);
  const pages = GROUPS.flatMap((g) => g.items).filter((i) => (i.admin ? ws.me.isAdmin : (ws.me.perms[i.perm] ?? 0) >= 1));
  const scope = (k: string, own: string, all: string) => ((ws.me.perms[k] ?? 0) >= 2 ? all : own);
  return (
    <div className="relative" ref={box}>
      <button onClick={() => setOpen((o) => !o)} aria-haspopup="menu" aria-expanded={open} aria-label="Your profile and account"
        className="grid size-10 place-items-center overflow-hidden rounded-full bg-surface ring-2 ring-brand/70 ring-offset-2 ring-offset-canvas transition hover:ring-brand">
        {ws.logoDataUrl
          // eslint-disable-next-line @next/next/no-img-element
          ? <img src={ws.logoDataUrl} alt="" className="size-full object-contain p-1" />
          : <span className="text-[13px] font-bold text-brand-ink">{initials(ws.companyName)}</span>}
      </button>
      {open && (
        <div role="menu" className="anim-pop absolute right-0 top-12 z-50 w-[min(92vw,330px)] overflow-hidden rounded-xl border border-line bg-surface shadow-pop">
          <div className="flex items-center gap-3 px-4 py-3.5" style={{ background: "linear-gradient(135deg, color-mix(in oklab, var(--brand) 14%, var(--surface)), var(--surface))" }}>
            <span className="relative">
              <Avatar name={ws.me.name} size={42} />
              <span className="absolute -bottom-0.5 -right-0.5 size-3 rounded-full bg-emerald-500 ring-2 ring-surface" title="Online" />
            </span>
            <div className="min-w-0">
              <p className="truncate text-[15px] font-semibold leading-tight">{ws.me.name}</p>
              {ws.me.email && <p className="truncate text-[12.5px] text-ink-2">{ws.me.email}</p>}
              <p className="mt-0.5 truncate text-[12px] text-ink-3">{ws.me.support ? "Platform support" : ws.me.roleName} at {ws.companyName}</p>
            </div>
          </div>
          <div className="border-t border-line px-4 py-3">
            <p className="mb-2 text-[12px] font-semibold text-ink-2">Your access in {ws.companyName}</p>
            <div className="flex flex-wrap gap-1">
              {pages.map((p) => <span key={p.href} className="rounded-md bg-surface-2 px-1.5 py-0.5 text-[11.5px] text-ink-2">{p.label}</span>)}
              {!pages.length && <span className="text-[12px] text-ink-3">No pages yet. Ask your admin.</span>}
            </div>
            {(ws.me.perms.leads ?? 0) >= 1 && ws.me.role !== "owner" && (
              <p className="mt-2 text-[11.5px] text-ink-3">Leads: {scope("leads", "your own", "everyone's")} · Calls: {scope("calls", "your own", "everyone's")}</p>
            )}
            {ws.companies.length > 1 && <p className="mt-2 text-[11.5px] text-ink-3">You can also open {ws.companies.length - 1} other {ws.companies.length === 2 ? "company" : "companies"} from the sidebar.</p>}
          </div>
          <div className="flex flex-col border-t border-line py-1">
            <button role="menuitem" onClick={onTheme} className="flex items-center gap-2.5 px-4 py-2 text-left text-[13.5px] hover:bg-surface-2">
              {dark ? <Sun size={16} /> : <Moon size={16} />} {dark ? "Light mode" : "Dark mode"}
            </button>
            {!ws.me.support && (
              <button role="menuitem" onClick={() => { setOpen(false); onPassword(); }} className="flex items-center gap-2.5 px-4 py-2 text-left text-[13.5px] hover:bg-surface-2">
                <KeyRound size={16} /> Change password
              </button>
            )}
            <button role="menuitem" onClick={onSignOut} className="flex items-center gap-2.5 px-4 py-2 text-left text-[13.5px] text-danger hover:bg-surface-2">
              <LogOut size={16} /> {ws.me.support ? "Leave support session" : "Sign out"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

type Note = { id: string; kind: string; title: string; body: string | null; link: string | null; readAt: string | null; createdAt: string };

function NotificationBell({ unread, onChange }: { unread: number; onChange: () => void }) {
  const [open, setOpen] = useState(false);
  const [list, setList] = useState<Note[] | null>(null);
  const [perm, setPerm] = useState<string>("default");
  const router = useRouter();
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { try { setPerm(typeof Notification === "undefined" ? "unsupported" : Notification.permission); } catch {} }, []);
  useEffect(() => {
    if (!open) return;
    api<Note[]>("/api/notifications").then(setList).catch(() => setList([]));
    const close = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);
  const readAll = async () => { await api("/api/notifications", { method: "POST", json: { all: true } }); setList((l) => l?.map((n) => ({ ...n, readAt: n.readAt ?? new Date().toISOString() })) ?? null); onChange(); };
  const go = async (n: Note) => {
    if (!n.readAt) { await api("/api/notifications", { method: "POST", json: { ids: [n.id] } }).catch(() => {}); onChange(); }
    setOpen(false);
    if (n.link) router.push(n.link);
  };
  const ask = async () => { try { setPerm(await Notification.requestPermission()); } catch {} };
  const ago = (iso: string) => { const m = Math.round((Date.now() - +new Date(iso)) / 60000); return m < 1 ? "now" : m < 60 ? `${m}m` : m < 1440 ? `${Math.round(m / 60)}h` : `${Math.round(m / 1440)}d`; };
  return (
    <div className="relative" ref={box}>
      <IconButton label={unread ? `${unread} unread notifications` : "Notifications"} onClick={() => setOpen((o) => !o)} className="relative">
        <Bell size={18} />
        {unread > 0 && <span className="absolute -right-0.5 -top-0.5 min-w-4 rounded-full bg-danger px-1 text-[10px] font-bold leading-4 text-white tnum">{unread > 99 ? "99+" : unread}</span>}
      </IconButton>
      {open && (
        <div className="anim-pop absolute right-0 top-11 z-50 w-[min(92vw,380px)] overflow-hidden rounded-xl border border-line bg-surface shadow-pop">
          <div className="flex items-center justify-between border-b border-line px-4 py-2.5">
            <p className="text-sm font-semibold">Notifications</p>
            {unread > 0 && <button onClick={readAll} className="text-[13px] text-brand hover:underline">Mark all read</button>}
          </div>
          {perm === "default" && (
            <button onClick={ask} className="block w-full border-b border-line bg-brand-softer px-4 py-2 text-left text-[13px] text-brand-ink hover:bg-brand-soft">
              Turn on desktop alerts for reminders and assignments
            </button>
          )}
          <ul className="max-h-[60vh] overflow-y-auto">
            {list === null && <li className="px-4 py-6 text-center text-sm text-ink-2">Loading…</li>}
            {list?.length === 0 && <li className="px-4 py-8 text-center text-sm text-ink-2">Nothing yet. Reminders, follow-ups and task updates show up here.</li>}
            {list?.map((n) => (
              <li key={n.id}>
                <button onClick={() => go(n)} className={cx("flex w-full gap-3 px-4 py-2.5 text-left hover:bg-surface-2", !n.readAt && "bg-brand-softer")}>
                  <span className={cx("mt-1.5 size-2 shrink-0 rounded-full", n.readAt ? "bg-transparent" : "bg-brand")} />
                  <span className="min-w-0 flex-1">
                    <span className="block text-[13.5px] leading-snug">{n.title}</span>
                    {n.body && <span className="block truncate text-xs text-ink-2">{n.body}</span>}
                  </span>
                  <span className="shrink-0 text-xs text-ink-3">{ago(n.createdAt)}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function QuickSearch() {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [results, setResults] = useState<ContactRow[]>([]);
  const [idx, setIdx] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const panel = useContactPanel();

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); input.current?.focus(); setOpen(true); }
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, []);

  useEffect(() => {
    if (!q.trim()) { setResults([]); return; }
    const t = setTimeout(() => {
      api<{ items: ContactRow[] }>(`/api/contacts?q=${encodeURIComponent(q)}&per=8`).then((r) => { setResults(r.items); setIdx(0); });
    }, 140);
    return () => clearTimeout(t);
  }, [q]);

  const choose = (c: ContactRow) => { panel.open(c.id); setOpen(false); setQ(""); input.current?.blur(); };

  return (
    <div className="relative w-full max-w-md">
      <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-3" />
      <input
        ref={input}
        value={q}
        onChange={(e) => { setQ(e.target.value); setOpen(true); }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") { e.preventDefault(); setIdx((i) => Math.min(i + 1, results.length - 1)); }
          if (e.key === "ArrowUp") { e.preventDefault(); setIdx((i) => Math.max(i - 1, 0)); }
          if (e.key === "Enter" && results[idx]) choose(results[idx]);
          if (e.key === "Escape") { setQ(""); input.current?.blur(); }
        }}
        placeholder="Find a lead by name, mobile or email"
        className="h-9 w-full rounded-lg border border-line bg-surface pl-9 pr-14 text-sm outline-none placeholder:text-ink-3 focus:border-brand focus:ring-3 focus:ring-brand/15"
      />
      <kbd className="pointer-events-none absolute right-2.5 top-1/2 hidden -translate-y-1/2 rounded border border-line px-1.5 text-[11px] text-ink-3 sm:block">Ctrl K</kbd>
      {open && q && (
        <div className="anim-pop absolute left-0 right-0 top-11 z-40 overflow-hidden rounded-xl border border-line bg-surface shadow-pop">
          {results.length === 0 ? (
            <p className="px-4 py-3 text-sm text-ink-2">No leads match “{q}”.</p>
          ) : (
            results.map((c, i) => (
              <button
                key={c.id}
                onMouseDown={() => choose(c)}
                onMouseEnter={() => setIdx(i)}
                className={cx("flex w-full items-center gap-3 px-3 py-2 text-left", i === idx && "bg-surface-2")}
              >
                <Avatar name={c.fullName} color={hueFor(c.fullName)} size={28} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{c.fullName}</span>
                  <span className="block truncate text-xs text-ink-3">{[c.phone, c.email].filter(Boolean).join(" · ")}</span>
                </span>
                <SourceMark source={c.source} size={16} />
                <StagePill stage={c.stage} />
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}
