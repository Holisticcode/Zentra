"use client";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowLeft, Bell, BellOff, Check, CheckCheck, Download, FileText, Hash, LogOut, Paperclip, PenSquare, Search, Send, Settings2, UserPlus, Users, X,
} from "lucide-react";
import { Avatar, Button, Input, Label, Modal, api, cx, useToast } from "@/components/ui";
import { useWorkspace } from "@/components/workspace";

type Kind = "direct" | "group" | "general";
type Attachment = { id: string; name: string; size: number; mime: string | null };
type Channel = {
  id: string; kind: Kind; name: string | null; isAdmin: boolean; createdBy: string | null; lastMessageAt: string;
  memberIds: string[]; unread: number; mentioned: number;
  last: { body: string; member_id: string | null; created_at: string; attachment: Attachment | null } | null;
};
type Presence = "online" | "away" | "offline";
type Person = { id: string; name: string; color: string; designation: string | null; presence: Presence; lastSeenAt: string | null };
type Msg = { id: string; channelId: string; memberId: string | null; body: string; createdAt: string; attachment: Attachment | null; mentions: string[] };
type Read = { memberId: string; lastReadAt: string };

const when = (iso: string) => {
  const d = new Date(iso), now = new Date();
  if (d.toDateString() === now.toDateString()) return d.toLocaleTimeString("en-AU", { hour: "numeric", minute: "2-digit" });
  return d.toLocaleDateString("en-AU", { day: "numeric", month: "short" });
};
const size = (n: number) => (n < 1024 ? `${n} B` : n < 1048576 ? `${Math.round(n / 1024)} KB` : `${(n / 1048576).toFixed(1)} MB`);
const DOT: Record<Presence, string> = { online: "bg-emerald-500", away: "bg-amber-400", offline: "bg-ink-3/40" };
const PRESENCE_LABEL: Record<Presence, string> = { online: "Active now", away: "Away", offline: "Offline" };
const seenAgo = (iso: string | null) => {
  if (!iso) return "Offline";
  const m = Math.round((Date.now() - +new Date(iso)) / 60000);
  return m < 60 ? `Last seen ${m}m ago` : `Last seen ${when(iso)}`;
};

function PersonAvatar({ p, size: s = 36 }: { p?: Person; size?: number }) {
  return (
    <span className="relative shrink-0">
      <Avatar name={p?.name ?? "?"} color={p?.color} size={s} />
      {p && <span className={cx("absolute -bottom-0.5 -right-0.5 size-3 rounded-full ring-2 ring-surface", DOT[p.presence])} title={PRESENCE_LABEL[p.presence]} />}
    </span>
  );
}

export function MessagesView() {
  const ws = useWorkspace();
  const toast = useToast();
  const router = useRouter();
  const params = useSearchParams();
  const [channels, setChannels] = useState<Channel[] | null>(null);
  const [people, setPeople] = useState<Person[]>([]);
  const [active, setActive] = useState<string | null>(params.get("c"));
  const [q, setQ] = useState("");
  const [modal, setModal] = useState<null | "group" | "manage" | "direct">(null);
  const [alerts, setAlerts] = useState<string>("default");

  const load = useCallback(() => api<{ channels: Channel[]; people: Person[] }>("/api/messages/channels")
    .then((r) => { setChannels(r.channels); setPeople(r.people); }).catch((e) => toast(e.message, "error")), [toast]);
  useEffect(() => { load(); const t = setInterval(load, 8000); return () => clearInterval(t); }, [load]);
  useEffect(() => { try { setAlerts(typeof Notification === "undefined" ? "unsupported" : Notification.permission); } catch {} }, []);
  useEffect(() => { const c = params.get("c"); if (c) setActive(c); }, [params]);

  const open = (id: string | null) => {
    setActive(id);
    router.replace(id ? `/messages?c=${id}` : "/messages", { scroll: false });
  };
  const person = (id: string | null) => people.find((p) => p.id === id);
  const otherOf = (c: Channel) => person(c.memberIds.find((m) => m !== ws.me.id) ?? null);
  const titleOf = (c: Channel) => (c.kind === "general" ? "General" : c.kind === "group" ? c.name ?? "Group" : otherOf(c)?.name ?? "Former team member");
  const directWith = (id: string) => channels?.find((c) => c.kind === "direct" && c.memberIds.includes(id));
  const startDirect = async (id: string) => {
    const existing = directWith(id);
    if (existing) return open(existing.id);
    try {
      const c = await api<{ id: string }>("/api/messages/channels", { method: "POST", json: { kind: "direct", memberId: id } });
      await load(); open(c.id);
    } catch (e) { toast((e as Error).message, "error"); }
  };
  const askAlerts = async () => {
    if (alerts === "unsupported") return toast("This browser can't show desktop alerts.", "error");
    if (alerts === "granted") return toast("Desktop alerts are on. Turn them off in your browser's site settings.");
    try { const p = await Notification.requestPermission(); setAlerts(p); toast(p === "granted" ? "Desktop alerts are on" : "Desktop alerts stay off", p === "granted" ? undefined : "error"); } catch {}
  };

  const s = q.trim().toLowerCase();
  const match = (t: string) => !s || t.toLowerCase().includes(s);
  const general = channels?.find((c) => c.kind === "general");
  const groups = (channels ?? []).filter((c) => c.kind === "group" && match(titleOf(c)));
  const others = people.filter((p) => p.id !== ws.me.id);
  const online = others.filter((p) => p.presence !== "offline");
  // Everyone is listed under direct messages; people you've talked to most recently first.
  const dms = others.filter((p) => match(p.name)).map((p) => ({ p, c: directWith(p.id) }))
    .sort((a, b) => (b.c ? +new Date(b.c.lastMessageAt) : 0) - (a.c ? +new Date(a.c.lastMessageAt) : 0) || a.p.name.localeCompare(b.p.name));
  const current = channels?.find((c) => c.id === active) ?? null;

  if (!ws.me.id) return <p className="py-20 text-center text-sm text-ink-2">Messages aren&apos;t available in a support session.</p>;

  const preview = (c: Channel) => {
    if (!c.last) return c.kind === "direct" ? "Say hello" : `${c.memberIds.length} members`;
    const who = c.last.member_id === ws.me.id ? "You: " : c.kind !== "direct" ? `${person(c.last.member_id)?.name.split(" ")[0] ?? "Someone"}: ` : "";
    return who + (c.last.body || (c.last.attachment ? `📎 ${c.last.attachment.name}` : ""));
  };
  const Badge = ({ c }: { c?: Channel }) => (c && c.unread > 0
    ? <span className={cx("shrink-0 rounded-full px-1.5 text-[11px] font-semibold text-white tnum", c.mentioned ? "bg-danger" : "bg-brand")} title={c.mentioned ? "You were mentioned" : undefined}>{c.mentioned ? "@" : ""}{c.unread}</span>
    : null);
  const Section = ({ title, count, children }: { title: string; count?: number; children: ReactNode }) => (
    <li>
      <p className="flex items-center justify-between px-4 pb-1 pt-4 text-[11.5px] font-semibold text-ink-3"><span>{title}</span>{count !== undefined && <span className="tnum">{count}</span>}</p>
      <ul>{children}</ul>
    </li>
  );
  const row = (activeRow: boolean) => cx("flex w-full items-center gap-3 px-4 py-2 text-left transition-colors hover:bg-surface-2", activeRow && "bg-brand-softer");

  return (
    <div className="mx-auto flex h-[calc(100dvh-9.5rem)] max-w-[1400px] overflow-hidden rounded-2xl border border-line bg-surface">
      <aside className={cx("flex w-full flex-col border-r border-line md:w-[320px]", active && "hidden md:flex")}>
        <div className="flex items-center gap-1 px-4 pb-2 pt-3.5">
          <h1 className="flex-1 text-[17px] font-semibold">Messages</h1>
          <IconBtn label="New message" onClick={() => setModal("direct")}><PenSquare size={16} /></IconBtn>
          <IconBtn label="New group" onClick={() => setModal("group")}><Users size={16} /></IconBtn>
          <IconBtn label={current?.kind === "group" && current.isAdmin ? "Add people to this group" : "Add people (open a group you manage first)"}
            disabled={!(current?.kind === "group" && current.isAdmin)} onClick={() => setModal("manage")}><UserPlus size={16} /></IconBtn>
          <IconBtn label={alerts === "granted" ? "Desktop alerts are on" : "Turn on desktop alerts"} onClick={askAlerts}>
            {alerts === "granted" ? <Bell size={16} className="text-brand" /> : <BellOff size={16} />}
          </IconBtn>
        </div>
        <div className="px-3 pb-2">
          <label className="relative block">
            <Search size={15} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-3" /><span className="sr-only">Search people and groups</span>
            <Input className="pl-8" placeholder="Search people and groups" value={q} onChange={(e) => setQ(e.target.value)} />
          </label>
        </div>
        <ul className="flex-1 overflow-y-auto pb-3">
          {general && match("General") && (
            <li>
              <button onClick={() => open(general.id)} className={row(active === general.id)}>
                <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-brand text-white"><Hash size={17} /></span>
                <span className="min-w-0 flex-1">
                  <span className="flex justify-between gap-2"><span className={cx("truncate text-sm", general.unread ? "font-semibold" : "font-medium")}>General</span>{general.last && <span className="shrink-0 text-[11px] text-ink-3">{when(general.last.created_at)}</span>}</span>
                  <span className="flex justify-between gap-2"><span className="truncate text-[12.5px] text-ink-3">{general.last ? preview(general) : "Everyone in your organisation"}</span><Badge c={general} /></span>
                </span>
              </button>
            </li>
          )}

          {!s && (
            <Section title="Online" count={online.length}>
              {online.length === 0 && <li className="px-4 py-1.5 text-[13px] text-ink-3">No one else is online right now.</li>}
              {online.map((p) => (
                <li key={p.id}>
                  <button onClick={() => startDirect(p.id)} className={row(false)}>
                    <PersonAvatar p={p} size={30} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13.5px] font-medium">{p.name}</span>
                      <span className={cx("block text-[12px]", p.presence === "online" ? "text-emerald-600 dark:text-emerald-400" : "text-amber-600 dark:text-amber-400")}>{PRESENCE_LABEL[p.presence]}</span>
                    </span>
                  </button>
                </li>
              ))}
            </Section>
          )}

          <Section title="Groups" count={groups.length}>
            {groups.length === 0 && (
              <li><button onClick={() => setModal("group")} className="px-4 py-1.5 text-left text-[13px] text-brand hover:underline">{s ? "No groups match." : "Make a group for a project or an issue"}</button></li>
            )}
            {groups.map((c) => (
              <li key={c.id}>
                <button onClick={() => open(c.id)} className={row(active === c.id)}>
                  <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-brand-soft text-[13px] font-bold text-brand-ink">{(c.name ?? "G").slice(0, 2).toUpperCase()}</span>
                  <span className="min-w-0 flex-1">
                    <span className="flex justify-between gap-2"><span className={cx("truncate text-sm", c.unread ? "font-semibold" : "font-medium")}>{titleOf(c)}</span>{c.last && <span className="shrink-0 text-[11px] text-ink-3">{when(c.last.created_at)}</span>}</span>
                    <span className="flex justify-between gap-2"><span className={cx("truncate text-[12.5px]", c.unread ? "text-ink" : "text-ink-3")}>{preview(c)}</span><Badge c={c} /></span>
                  </span>
                </button>
              </li>
            ))}
          </Section>

          <Section title="Direct messages" count={dms.length}>
            {dms.map(({ p, c }) => (
              <li key={p.id}>
                <button onClick={() => (c ? open(c.id) : startDirect(p.id))} className={row(!!c && active === c.id)}>
                  <PersonAvatar p={p} />
                  <span className="min-w-0 flex-1">
                    <span className="flex justify-between gap-2"><span className={cx("truncate text-sm", c?.unread ? "font-semibold" : "font-medium")}>{p.name}</span>{c?.last && <span className="shrink-0 text-[11px] text-ink-3">{when(c.last.created_at)}</span>}</span>
                    <span className="flex justify-between gap-2">
                      <span className={cx("truncate text-[12.5px]", c?.unread ? "text-ink" : "text-ink-3")}>{c?.last ? preview(c) : p.designation ?? PRESENCE_LABEL[p.presence]}</span>
                      <Badge c={c} />
                    </span>
                  </span>
                </button>
              </li>
            ))}
            {channels !== null && !dms.length && <li className="px-4 py-3 text-[13px] text-ink-2">{s ? "No one matches." : "No one else in this company can sign in yet."}</li>}
          </Section>
        </ul>
      </aside>

      <section className={cx("min-w-0 flex-1 flex-col", active ? "flex" : "hidden md:flex")}>
        {current ? (
          <Thread key={current.id} channel={current} people={people} title={titleOf(current)} other={current.kind === "direct" ? otherOf(current) : undefined}
            onBack={() => open(null)} onManage={() => setModal("manage")} onRead={load} />
        ) : (
          <div className="grid flex-1 place-items-center p-8 text-center">
            <div>
              <span className="mx-auto grid size-14 place-items-center rounded-2xl bg-brand-soft text-brand"><Hash size={26} /></span>
              <p className="mt-3 font-semibold">Team messages for {ws.companyName}</p>
              <p className="mt-1 max-w-sm text-sm text-ink-2">Post to General for everyone, message one person, or make a group. Type @ to mention someone and the paperclip to share a file. Only people in this company can see these messages.</p>
              {general && <Button variant="primary" className="mt-4" onClick={() => open(general.id)}>Open General</Button>}
            </div>
          </div>
        )}
      </section>
      {modal === "group" && <GroupModal people={others} onClose={() => setModal(null)} onDone={async (id) => { setModal(null); await load(); open(id); }} />}
      {modal === "manage" && current?.kind === "group" && <GroupModal channel={current} people={others} onClose={() => setModal(null)} onDone={async (id) => { setModal(null); await load(); open(id || null); }} />}
      {modal === "direct" && <PickPerson people={others} onClose={() => setModal(null)} onPick={(id) => { setModal(null); startDirect(id); }} />}
    </div>
  );
}

function IconBtn({ label, onClick, disabled, children }: { label: string; onClick: () => void; disabled?: boolean; children: ReactNode }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} title={label} aria-label={label}
      className="grid size-8 place-items-center rounded-lg text-ink-2 transition-colors hover:bg-surface-2 hover:text-ink disabled:cursor-not-allowed disabled:opacity-35">
      {children}
    </button>
  );
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function Thread({ channel, people, title, other, onBack, onManage, onRead }: {
  channel: Channel; people: Person[]; title: string; other?: Person; onBack: () => void; onManage: () => void; onRead: () => void;
}) {
  const ws = useWorkspace();
  const toast = useToast();
  const [msgs, setMsgs] = useState<Msg[] | null>(null);
  const [reads, setReads] = useState<Read[]>([]);
  const [text, setText] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [sending, setSending] = useState(false);
  const [mention, setMention] = useState<{ q: string; at: number; idx: number } | null>(null);
  const picked = useRef(new Map<string, string>()); // name -> member id, for mentions chosen in this draft
  const end = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const last = useRef<string | null>(null);
  const person = (id: string | null) => people.find((p) => p.id === id);
  const members = people.filter((p) => channel.memberIds.includes(p.id) && p.id !== ws.me.id);

  const poll = useCallback(async (initial = false) => {
    const url = `/api/messages/channels/${channel.id}${!initial && last.current ? `?after=${encodeURIComponent(last.current)}` : ""}`;
    const r = await api<{ messages: Msg[]; reads: Read[] }>(url).catch(() => null);
    if (!r) return;
    setReads(r.reads);
    if (initial) setMsgs(r.messages); else if (r.messages.length) setMsgs((m) => [...(m ?? []), ...r.messages.filter((x) => !(m ?? []).some((y) => y.id === x.id))]);
    if (r.messages.length) { last.current = r.messages[r.messages.length - 1].createdAt; if (!initial) onRead(); window.dispatchEvent(new Event("zentra:refresh-counts")); }
  }, [channel.id, onRead]);
  useEffect(() => {
    poll(true).then(() => { onRead(); window.dispatchEvent(new Event("zentra:refresh-counts")); });
    const t = setInterval(() => poll(), 3000);
    return () => clearInterval(t);
  }, [poll]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [msgs?.length]);

  const candidates = mention ? members.filter((p) => p.name.toLowerCase().includes(mention.q.toLowerCase())).slice(0, 6) : [];
  const onType = (v: string, caret: number) => {
    setText(v);
    const before = v.slice(0, caret);
    const m = before.match(/(?:^|\s)@([^\s@]{0,30})$/);
    setMention(m ? { q: m[1], at: caret - m[1].length - 1, idx: 0 } : null);
  };
  const choose = (p: Person) => {
    if (!mention) return;
    const caret = box.current?.selectionStart ?? text.length;
    const next = `${text.slice(0, mention.at)}@${p.name} ${text.slice(caret)}`;
    picked.current.set(p.name, p.id);
    setText(next); setMention(null);
    requestAnimationFrame(() => { const pos = mention.at + p.name.length + 2; box.current?.focus(); box.current?.setSelectionRange(pos, pos); });
  };

  const send = async () => {
    const body = text.trim();
    if ((!body && !file) || sending) return;
    // Mentions are the names picked from the list that are still in the message (General: anyone typed by full name).
    const ids = new Set<string>();
    for (const [name, id] of picked.current) if (body.includes(`@${name}`)) ids.add(id);
    for (const p of members) if (body.includes(`@${p.name}`)) ids.add(p.id);
    const mentions = [...ids];
    setSending(true);
    try {
      let m: Msg;
      if (file) {
        const fd = new FormData();
        fd.set("file", file); fd.set("body", body); fd.set("mentions", JSON.stringify(mentions));
        const res = await fetch(`/api/messages/channels/${channel.id}`, { method: "POST", body: fd });
        const j = await res.json();
        if (!res.ok) throw new Error(j.error ?? "Couldn't send the file.");
        m = j;
      } else {
        m = await api<Msg>(`/api/messages/channels/${channel.id}`, { method: "POST", json: { body, mentions } });
      }
      setMsgs((x) => [...(x ?? []), m]); last.current = m.createdAt;
      setText(""); setFile(null); picked.current.clear(); onRead();
    } catch (e) { toast((e as Error).message, "error"); }
    finally { setSending(false); }
  };

  const grouped = useMemo(() => (msgs ?? []).map((m, i, arr) => {
    const prev = arr[i - 1];
    const newDay = !prev || new Date(prev.createdAt).toDateString() !== new Date(m.createdAt).toDateString();
    const head = newDay || !prev || prev.memberId !== m.memberId || +new Date(m.createdAt) - +new Date(prev.createdAt) > 5 * 60000;
    return { m, newDay, head };
  }), [msgs]);

  const render = (m: Msg, mine: boolean) => {
    const names = m.mentions.map((id) => person(id)?.name ?? (id === ws.me.id ? ws.me.name : null)).filter((n): n is string => !!n);
    if (!names.length || !m.body) return m.body;
    const re = new RegExp(`(@(?:${names.map(escapeRe).join("|")}))`, "g");
    return m.body.split(re).map((part, i) => (i % 2
      ? <span key={i} className={cx("rounded px-0.5 font-semibold", mine ? "bg-white/20" : part === `@${ws.me.name}` ? "bg-amber-200/70 text-amber-950 dark:bg-amber-400/30 dark:text-amber-100" : "bg-brand-soft text-brand-ink")}>{part}</span>
      : part));
  };
  const others = reads.filter((r) => r.memberId !== ws.me.id);
  const seen = (m: Msg) => others.filter((r) => +new Date(r.lastReadAt) >= +new Date(m.createdAt)).length;

  const subtitle = channel.kind === "general" ? `Everyone in your organisation · ${channel.memberIds.length} members`
    : channel.kind === "group" ? channel.memberIds.map((id) => (id === ws.me.id ? "You" : person(id)?.name)).filter(Boolean).join(", ")
    : other ? (other.presence === "offline" ? seenAgo(other.lastSeenAt) : PRESENCE_LABEL[other.presence]) : "";

  return (
    <>
      <header className="flex items-center gap-3 border-b border-line px-4 py-3">
        <button onClick={onBack} className="rounded p-1 text-ink-2 md:hidden" aria-label="Back to conversations"><ArrowLeft size={18} /></button>
        {channel.kind === "direct" ? <PersonAvatar p={other} size={36} />
          : <span className={cx("grid size-9 shrink-0 place-items-center rounded-xl", channel.kind === "general" ? "bg-brand text-white" : "bg-brand-soft text-brand-ink")}><Hash size={17} /></span>}
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold">{title}</p>
          <p className="truncate text-xs text-ink-3">{subtitle}</p>
        </div>
        {channel.kind === "group" && <Button size="sm" variant="ghost" icon={<Settings2 size={14} />} onClick={onManage}>{channel.isAdmin ? "Manage" : "Members"}</Button>}
      </header>
      <div className="flex-1 overflow-y-auto px-4 py-3">
        {msgs === null && <p className="py-10 text-center text-sm text-ink-3">Loading…</p>}
        {msgs?.length === 0 && (
          <p className="py-10 text-center text-sm text-ink-2">
            {channel.kind === "general" ? "This is where announcements and questions for the whole company go. Say hello." : "No messages yet. Say hello."}
          </p>
        )}
        {grouped.map(({ m, newDay, head }) => {
          const mine = m.memberId === ws.me.id;
          const who = person(m.memberId);
          const n = mine ? seen(m) : 0;
          const all = mine && others.length > 0 && n === others.length;
          const forMe = !mine && m.mentions.includes(ws.me.id ?? "");
          return (
            <div key={m.id}>
              {newDay && <p className="my-3 text-center text-[11.5px] text-ink-3">{new Date(m.createdAt).toLocaleDateString("en-AU", { weekday: "long", day: "numeric", month: "long" })}</p>}
              <div className={cx("flex gap-2", mine && "flex-row-reverse", head ? "mt-3" : "mt-0.5")}>
                <span className="w-8 shrink-0">{head && !mine && <Avatar name={who?.name ?? "?"} color={who?.color} size={30} />}</span>
                <div className={cx("flex max-w-[75%] flex-col", mine ? "items-end" : "items-start")}>
                  {head && <p className="mb-0.5 text-[11.5px] text-ink-3">{mine ? "You" : who?.name ?? "Former member"} · {new Date(m.createdAt).toLocaleTimeString("en-AU", { hour: "numeric", minute: "2-digit" })}</p>}
                  {m.attachment && <FileChip a={m.attachment} mine={mine} />}
                  {m.body && (
                    <p className={cx("inline-block whitespace-pre-wrap break-words rounded-2xl px-3.5 py-2 text-left text-[14px]",
                      mine ? "bg-brand text-white" : forMe ? "bg-amber-50 ring-1 ring-amber-300 dark:bg-amber-400/10 dark:ring-amber-400/40" : "bg-surface-2", m.attachment && "mt-1")}>
                      {render(m, mine)}
                    </p>
                  )}
                  {mine && (
                    <span className={cx("mt-0.5 flex items-center gap-1 text-[11px]", all ? "text-brand" : "text-ink-3")}
                      title={channel.kind === "direct" ? (all ? "Seen" : "Sent") : `Seen by ${n} of ${others.length}`}>
                      {all ? <CheckCheck size={13} /> : <Check size={13} />}
                      {channel.kind !== "direct" && n > 0 && !all && <span className="tnum">{n}</span>}
                      <span className="sr-only">{all ? "Seen" : n ? `Seen by ${n}` : "Sent"}</span>
                    </span>
                  )}
                </div>
              </div>
            </div>
          );
        })}
        <div ref={end} />
      </div>
      <form className="relative border-t border-line p-3" onSubmit={(e) => { e.preventDefault(); send(); }}>
        {mention && candidates.length > 0 && (
          <ul role="listbox" aria-label="Mention someone" className="anim-pop absolute bottom-full left-3 z-20 mb-1 w-72 overflow-hidden rounded-xl border border-line bg-surface py-1 shadow-pop">
            {candidates.map((p, i) => (
              <li key={p.id}>
                <button type="button" role="option" aria-selected={i === mention.idx} onMouseDown={(e) => { e.preventDefault(); choose(p); }}
                  className={cx("flex w-full items-center gap-2.5 px-3 py-1.5 text-left", i === mention.idx && "bg-surface-2")}>
                  <PersonAvatar p={p} size={26} />
                  <span className="min-w-0 flex-1"><span className="block truncate text-[13.5px] font-medium">{p.name}</span><span className="block truncate text-[11.5px] text-ink-3">{p.designation ?? PRESENCE_LABEL[p.presence]}</span></span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {file && (
          <div className="mb-2 flex items-center gap-2 rounded-lg bg-surface-2 px-3 py-1.5 text-[13px]">
            <Paperclip size={14} className="text-ink-3" /><span className="min-w-0 flex-1 truncate">{file.name}</span><span className="text-ink-3">{size(file.size)}</span>
            <button type="button" onClick={() => setFile(null)} aria-label="Remove file" className="rounded p-0.5 text-ink-3 hover:text-ink"><X size={14} /></button>
          </div>
        )}
        <div className="flex items-end gap-2">
          <input ref={fileInput} type="file" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) { if (f.size > 10 * 1024 * 1024) toast("Files can be up to 10 MB.", "error"); else setFile(f); } e.target.value = ""; }} />
          <button type="button" onClick={() => fileInput.current?.click()} aria-label="Attach a file" title="Attach a file (up to 10 MB)"
            className="grid size-10 shrink-0 place-items-center rounded-xl text-ink-2 hover:bg-surface-2 hover:text-ink"><Paperclip size={18} /></button>
          <textarea ref={box} rows={1} value={text} aria-label="Message"
            placeholder={channel.kind === "general" ? "Message everyone — type @ to mention someone" : `Message ${title}`}
            onChange={(e) => onType(e.target.value, e.target.selectionStart)}
            onKeyDown={(e) => {
              if (mention && candidates.length) {
                if (e.key === "ArrowDown") { e.preventDefault(); setMention({ ...mention, idx: (mention.idx + 1) % candidates.length }); return; }
                if (e.key === "ArrowUp") { e.preventDefault(); setMention({ ...mention, idx: (mention.idx - 1 + candidates.length) % candidates.length }); return; }
                if (e.key === "Enter" || e.key === "Tab") { e.preventDefault(); choose(candidates[mention.idx]); return; }
                if (e.key === "Escape") { setMention(null); return; }
              }
              if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); }
            }}
            className="max-h-40 min-h-10 flex-1 resize-none rounded-xl border border-line bg-surface px-3 py-2 text-sm outline-none focus:border-brand focus:ring-3 focus:ring-brand/15" />
          <Button variant="primary" disabled={(!text.trim() && !file) || sending} aria-label="Send" className="h-10"><Send size={16} /></Button>
        </div>
      </form>
    </>
  );
}

function FileChip({ a, mine }: { a: Attachment; mine: boolean }) {
  const url = `/api/messages/files/${a.id}`;
  if (a.mime && /^image\/(png|jpeg|gif|webp)$/.test(a.mime)) {
    return (
      <a href={`${url}?view=1`} target="_blank" rel="noopener noreferrer" className="block overflow-hidden rounded-xl border border-line">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={`${url}?view=1`} alt={a.name} loading="lazy" className="max-h-60 max-w-[280px] object-cover" />
      </a>
    );
  }
  return (
    <a href={url} className={cx("flex max-w-[300px] items-center gap-2.5 rounded-xl border px-3 py-2 text-left", mine ? "border-brand/30 bg-brand-softer" : "border-line bg-surface")}>
      <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-brand-soft text-brand-ink"><FileText size={17} /></span>
      <span className="min-w-0 flex-1"><span className="block truncate text-[13.5px] font-medium">{a.name}</span><span className="block text-[11.5px] text-ink-3">{size(a.size)}</span></span>
      <Download size={15} className="shrink-0 text-ink-3" />
    </a>
  );
}

function PickPerson({ people, onClose, onPick }: { people: Person[]; onClose: () => void; onPick: (id: string) => void }) {
  const [q, setQ] = useState("");
  const list = people.filter((p) => p.name.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <Modal open onClose={onClose} title="New message" width={420}>
      <Input autoFocus placeholder="Who do you want to message?" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search people" />
      <ul className="-mx-2 mt-2 max-h-[50vh] overflow-y-auto">
        {list.map((p) => (
          <li key={p.id}>
            <button onClick={() => onPick(p.id)} className="flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left hover:bg-surface-2">
              <PersonAvatar p={p} size={32} />
              <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{p.name}</span><span className="block truncate text-xs text-ink-3">{p.designation ?? PRESENCE_LABEL[p.presence]}</span></span>
            </button>
          </li>
        ))}
        {!list.length && <li className="px-2 py-6 text-center text-sm text-ink-2">No one matches.</li>}
      </ul>
    </Modal>
  );
}

function GroupModal({ channel, people, onClose, onDone }: { channel?: Channel; people: Person[]; onClose: () => void; onDone: (id: string) => void }) {
  const ws = useWorkspace();
  const toast = useToast();
  const [name, setName] = useState(channel?.name ?? "");
  const [members, setMembers] = useState<string[]>(channel?.memberIds.filter((m) => m !== ws.me.id) ?? []);
  const [q, setQ] = useState("");
  const save = async () => {
    try {
      if (!channel) { const c = await api<{ id: string }>("/api/messages/channels", { method: "POST", json: { kind: "group", name, memberIds: members } }); onDone(c.id); return; }
      const before = channel.memberIds.filter((m) => m !== ws.me.id);
      await api(`/api/messages/channels/${channel.id}`, { method: "PATCH", json: { name, add: members.filter((m) => !before.includes(m)), remove: before.filter((m) => !members.includes(m)) } });
      onDone(channel.id);
    } catch (e) { toast((e as Error).message, "error"); }
  };
  const leave = async () => {
    if (!channel || !confirm("Leave this group? You won't see its messages any more.")) return;
    try { await api(`/api/messages/channels/${channel.id}`, { method: "DELETE" }); onDone(""); } catch (e) { toast((e as Error).message, "error"); }
  };
  const editable = !channel || channel.isAdmin;
  const shown = people.filter((p) => p.name.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <Modal open onClose={onClose} title={channel ? (editable ? `Manage ${channel.name}` : channel.name ?? "Group") : "New group"} width={500}
      footer={<>{channel && <Button variant="ghost" icon={<LogOut size={14} />} onClick={leave} className="mr-auto">Leave group</Button>}<Button onClick={onClose}>{editable ? "Cancel" : "Close"}</Button>{editable && <Button variant="primary" disabled={!name.trim() || !members.length} onClick={save}>{channel ? "Save" : "Create group"}</Button>}</>}>
      <div className="flex flex-col gap-3">
        <div><Label>Group name</Label><Input autoFocus={!channel} disabled={!editable} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. November intake issues" /></div>
        <div>
          <Label hint={`${members.length + 1} including you · only members can see the group`}>Members</Label>
          {editable && <Input className="mb-2" placeholder="Find people" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Find people" />}
          <ul className="max-h-[40vh] overflow-y-auto rounded-xl border border-line">
            {shown.map((p) => {
              const on = members.includes(p.id);
              return (
                <li key={p.id}>
                  <label className={cx("flex items-center gap-3 px-3 py-2", editable && "cursor-pointer hover:bg-surface-2")}>
                    <input type="checkbox" className="size-4 accent-[var(--brand)]" checked={on} disabled={!editable}
                      onChange={() => setMembers(on ? members.filter((x) => x !== p.id) : [...members, p.id])} />
                    <PersonAvatar p={p} size={28} />
                    <span className="min-w-0 flex-1"><span className="block truncate text-sm">{p.name}</span><span className="block truncate text-xs text-ink-3">{p.designation ?? PRESENCE_LABEL[p.presence]}</span></span>
                  </label>
                </li>
              );
            })}
          </ul>
        </div>
        {!editable && <p className="text-xs text-ink-3">Only the group&apos;s admin can rename it or change members.</p>}
      </div>
    </Modal>
  );
}
