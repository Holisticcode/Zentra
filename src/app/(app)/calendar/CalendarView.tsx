"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Check, ChevronLeft, ChevronRight, MapPin, Plus, Trash2 } from "lucide-react";
import { Avatar, Button, Input, Label, Modal, Select, Toggle, api, cx, useToast } from "@/components/ui";
import { useWorkspace } from "@/components/workspace";
import type { CalItem } from "@/lib/calendar";
import { DONE_COLOR } from "@/lib/colors";

const KIND: Record<string, { label: string; color: string }> = {
  meeting: { label: "Meeting", color: "#5B47E0" }, call: { label: "Call", color: "#0EA5E9" }, follow_up: { label: "Follow-up", color: "#F59E0B" },
  reminder: { label: "Reminder", color: "#EC4899" }, other: { label: "Other", color: "#64748B" }, task: { label: "Task due", color: "#10B981" },
  done: { label: "Task completed", color: DONE_COLOR },
};
const isDone = (i: CalItem) => i.kind === "task" && (i.taskStatus === "done" || i.taskStatus === "closed");
/** Legend key of an item: its event type, "done" for completed tasks, or its kind. */
const keyOf = (i: CalItem) => (isDone(i) ? "done" : i.kind === "event" ? (KIND[i.type] ? i.type : "other") : i.kind);
const SHOWN_KEY = "zentra.calendar.hidden";
const HOURS = Array.from({ length: 15 }, (_, i) => i + 7); // 7am – 9pm
const PX = 48;
const ymd = (d: Date) => d.toLocaleDateString("en-CA");
const hhmm = (d: Date) => d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
const startOfWeek = (d: Date) => { const x = new Date(d); x.setHours(0, 0, 0, 0); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; };
const addDays = (d: Date, n: number) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const colorOf = (i: CalItem) => KIND[keyOf(i)]?.color ?? "#64748B";

type Draft = { id?: string; title: string; type: string; date: string; start: string; end: string; allDay: boolean; memberIds: string[]; contactId: string | null; contactName?: string | null; location: string; description: string; reminderMin: string };

export function CalendarView() {
  // Dates depend on the browser's time zone, so render only in the browser.
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  return ready ? <CalendarInner /> : <p className="py-20 text-center text-sm text-ink-3">Loading calendar…</p>;
}

function CalendarInner() {
  const ws = useWorkspace();
  const router = useRouter();
  const params = useSearchParams();
  const toast = useToast();
  const [view, setView] = useState<"day" | "week" | "month">(() => (["day", "week", "month"].includes(params.get("view") ?? "") ? params.get("view") as "day" : "week"));
  const [cursor, setCursor] = useState(() => { const d = params.get("date"); return d ? new Date(d + "T09:00:00") : new Date(); });
  const [who, setWho] = useState(ws.me.perms.calendar >= 2 ? "" : ws.me.id ?? "");
  const [all, setAll] = useState<CalItem[]>([]);
  const [draft, setDraft] = useState<Draft | null>(null);
  // Legend checkboxes: which kinds to show. Remembered in this browser.
  const [hidden, setHidden] = useState<string[]>(() => { try { return JSON.parse(localStorage.getItem(SHOWN_KEY) ?? "[]"); } catch { return []; } });
  const toggleKind = (k: string) => setHidden((h) => {
    const next = h.includes(k) ? h.filter((x) => x !== k) : [...h, k];
    try { localStorage.setItem(SHOWN_KEY, JSON.stringify(next)); } catch {}
    return next;
  });
  const items = useMemo(() => all.filter((i) => !hidden.includes(keyOf(i))), [all, hidden]);

  const range = useMemo(() => {
    if (view === "day") { const s = new Date(cursor); s.setHours(0, 0, 0, 0); return { from: s, to: addDays(s, 1) }; }
    if (view === "week") { const s = startOfWeek(cursor); return { from: s, to: addDays(s, 7) }; }
    const first = new Date(cursor.getFullYear(), cursor.getMonth(), 1);
    const s = startOfWeek(first);
    return { from: s, to: addDays(s, 42) };
  }, [view, cursor]);

  const load = useCallback(() => {
    const p = new URLSearchParams({ from: range.from.toISOString(), to: range.to.toISOString(), ...(who ? { who } : {}) });
    api<CalItem[]>(`/api/events?${p}`).then(setAll).catch((e) => toast(e.message, "error"));
  }, [range, who, toast]);
  useEffect(() => { load(); }, [load]);

  const move = (n: number) => setCursor((c) => (view === "day" ? addDays(c, n) : view === "week" ? addDays(c, 7 * n) : new Date(c.getFullYear(), c.getMonth() + n, 1)));
  const openDay = (d: Date) => { setCursor(d); setView("day"); };
  const newAt = (d: Date, allDay = false) => {
    const s = new Date(d); if (!allDay && s.getMinutes() % 30) s.setMinutes(0);
    const e = new Date(s.getTime() + 30 * 60000);
    setDraft({ title: "", type: "meeting", date: ymd(s), start: allDay ? "09:00" : hhmm(s), end: allDay ? "09:30" : hhmm(e), allDay, memberIds: [], contactId: null, location: "", description: "", reminderMin: "15" });
  };
  const openItem = (i: CalItem) => {
    if (i.id.startsWith("agg-")) return router.push("/follow-ups");
    if (i.kind === "follow_up") return router.push(`/calendar?${new URLSearchParams({ ...Object.fromEntries(params), contact: i.contactId! })}`, { scroll: false });
    if (i.kind === "task") return router.push(`/tasks?task=${i.id.replace("task-", "")}`);
    const s = new Date(i.start), e = new Date(i.end);
    setDraft({ id: i.id, title: i.title, type: i.type, date: ymd(s), start: hhmm(s), end: hhmm(e), allDay: i.allDay, memberIds: i.memberIds, contactId: i.contactId ?? null, contactName: i.contactName, location: i.location ?? "", description: i.description ?? "", reminderMin: i.reminderMin == null ? "" : String(i.reminderMin) });
  };

  const title = view === "day" ? cursor.toLocaleDateString("en-AU", { weekday: "long", day: "numeric", month: "long", year: "numeric" }) : view === "week"
    ? `${range.from.toLocaleDateString("en-AU", { day: "numeric", month: "short" })} – ${addDays(range.to, -1).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" })}`
    : cursor.toLocaleDateString("en-AU", { month: "long", year: "numeric" });

  return (
    <div className="mx-auto flex max-w-[1500px] flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[26px] font-semibold tracking-tight">Calendar</h1>
          <p className="text-sm text-ink-2">Meetings, lead follow-ups and task due dates in one place. You get a reminder before each one.</p>
        </div>
        <Button variant="primary" icon={<Plus size={16} />} onClick={() => newAt(new Date(Math.ceil(Date.now() / 1800000) * 1800000))}>New event</Button>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="ghost" size="sm" onClick={() => move(-1)} aria-label={`Previous ${view}`}><ChevronLeft size={17} /></Button>
        <Button size="sm" onClick={() => setCursor(new Date())}>Today</Button>
        <Button variant="ghost" size="sm" onClick={() => move(1)} aria-label={`Next ${view}`}><ChevronRight size={17} /></Button>
        <h2 className="ml-1 text-[17px] font-semibold">{title}</h2>
        <label className="ml-1"><span className="sr-only">Go to date</span>
          <Input type="date" value={ymd(cursor)} onChange={(e) => e.target.value && setCursor(new Date(e.target.value + "T09:00:00"))} className="!h-8 !w-40 text-[13px]" />
        </label>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <fieldset className="flex flex-wrap gap-x-3 gap-y-1 text-[13px] text-ink-2">
            <legend className="sr-only">Show on the calendar</legend>
            {Object.entries(KIND).filter(([k]) => k !== "other").map(([k, v]) => {
              const on = !hidden.includes(k);
              return (
                <label key={k} className={cx("flex cursor-pointer select-none items-center gap-1.5 rounded-md py-0.5", !on && "opacity-50")}>
                  <input type="checkbox" checked={on} onChange={() => toggleKind(k)} className="peer sr-only" />
                  <span className="grid size-4 place-items-center rounded border-2 peer-focus-visible:ring-2 peer-focus-visible:ring-brand/40" style={{ borderColor: v.color, background: on ? v.color : "transparent" }}>
                    {on && <Check size={11} strokeWidth={3.5} className="text-white" />}
                  </span>
                  {v.label}
                </label>
              );
            })}
          </fieldset>
          {ws.me.perms.calendar >= 2 && (
            <Select aria-label="Whose calendar" value={who} onChange={(e) => setWho(e.target.value)} className="!h-8 !w-44 text-[13px]">
              <option value="">Everyone</option>{ws.team.map((m) => <option key={m.id} value={m.id}>{m.id === ws.me.id ? "Me" : m.name}</option>)}
            </Select>
          )}
          <div className="flex rounded-lg border border-line bg-surface p-0.5">
            {(["day", "week", "month"] as const).map((v) => <button key={v} onClick={() => setView(v)} aria-pressed={view === v} className={cx("rounded-md px-3 py-1 text-[13px] capitalize", view === v ? "bg-surface-2 font-semibold" : "text-ink-2")}>{v}</button>)}
          </div>
        </div>
      </div>
      {view === "month"
        ? <Month cursor={cursor} from={range.from} items={items} onNew={(d) => newAt(d, false)} onOpen={openItem} onDay={openDay} />
        : <Week from={range.from} count={view === "day" ? 1 : 7} items={items} onNew={newAt} onOpen={openItem} onDay={openDay} />}
      {draft && <EventModal draft={draft} onClose={() => setDraft(null)} onSaved={() => { setDraft(null); load(); }} />}
    </div>
  );
}

/** More than two lead follow-ups in the same hour become one "N follow-ups" block. */
function groupFollowUps(list: CalItem[]) {
  const byHour = new Map<string, CalItem[]>();
  for (const i of list) if (i.kind === "follow_up") { const s = new Date(i.start); s.setMinutes(0, 0, 0); const k = s.toISOString(); byHour.set(k, [...(byHour.get(k) ?? []), i]); }
  const out = list.filter((i) => i.kind !== "follow_up");
  for (const [k, group] of byHour) {
    if (group.length <= 2) { out.push(...group); continue; }
    out.push({ id: `agg-${k}`, kind: "follow_up", type: "follow_up", title: `${group.length} follow-ups`, start: k, end: new Date(+new Date(k) + 45 * 60000).toISOString(), allDay: false, memberIds: [], description: group.map((g) => g.contactName).join(", ") });
  }
  return out;
}

function Week({ from, count, items, onNew, onOpen, onDay }: { from: Date; count: number; items: CalItem[]; onNew: (d: Date, allDay?: boolean) => void; onOpen: (i: CalItem) => void; onDay: (d: Date) => void }) {
  const days = Array.from({ length: count }, (_, i) => addDays(from, i));
  const cols = { gridTemplateColumns: `56px repeat(${count}, minmax(0, 1fr))` };
  const [now, setNow] = useState(new Date());
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 60_000); return () => clearInterval(t); }, []);
  return (
    <div className="overflow-hidden rounded-2xl border border-line bg-surface">
      <div className="relative overflow-x-auto">
        <div className={count > 1 ? "min-w-[860px]" : ""}>
          <div className="grid border-b border-line" style={cols}>
            <div />
            {days.map((d) => (
              <button key={ymd(d)} onClick={() => onDay(d)} disabled={count === 1} title={count > 1 ? "Open this day" : undefined}
                className={cx("border-l border-line px-2 py-2 text-center enabled:hover:bg-surface-2", ymd(d) === ymd(now) && "bg-brand-softer")}>
                <p className="text-[11.5px] text-ink-3">{d.toLocaleDateString("en-AU", { weekday: count > 1 ? "short" : "long" })}</p>
                <p className={cx("text-[18px] font-semibold", ymd(d) === ymd(now) && "text-brand")}>{d.getDate()}</p>
              </button>
            ))}
          </div>
          <div className="grid border-b border-line" style={cols}>
            <div className="py-1.5 pr-2 text-right text-[11px] text-ink-3">all day</div>
            {days.map((d) => (
              <div key={ymd(d)} onDoubleClick={() => onNew(new Date(ymd(d) + "T09:00:00"), true)} className="flex min-h-8 flex-col gap-0.5 border-l border-line p-1">
                {items.filter((i) => i.allDay && i.start.slice(0, 10) === ymd(d)).map((i) => (
                  <button key={i.id} onClick={() => onOpen(i)} className="truncate rounded px-1.5 py-0.5 text-left text-[11.5px] font-medium text-white" style={{ background: colorOf(i) }}>{isDone(i) && <Check size={11} strokeWidth={3} className="mr-0.5 inline -translate-y-px" />}{i.title}</button>
                ))}
              </div>
            ))}
          </div>
          <div className="relative grid max-h-[68vh] overflow-y-auto" style={cols}>
            <div>{HOURS.map((h) => <div key={h} style={{ height: PX }} className="pr-2 text-right text-[11px] text-ink-3">{h === 12 ? "12 pm" : h > 12 ? `${h - 12} pm` : `${h} am`}</div>)}</div>
            {days.map((d) => {
              const list = groupFollowUps(items.filter((i) => !i.allDay && ymd(new Date(i.start)) === ymd(d)));
              return (
                <div key={ymd(d)} className="relative border-l border-line">
                  {HOURS.map((h) => (
                    <div key={h} style={{ height: PX }} className="border-b border-line/60 hover:bg-surface-2/60"
                      onClick={(e) => { const half = e.nativeEvent.offsetY > PX / 2 ? 30 : 0; const t = new Date(d); t.setHours(h, half, 0, 0); onNew(t); }} />
                  ))}
                  {ymd(d) === ymd(now) && now.getHours() >= 7 && now.getHours() < 22 && (
                    <div className="pointer-events-none absolute inset-x-0 h-0.5 bg-danger" style={{ top: (now.getHours() - 7 + now.getMinutes() / 60) * PX }} />
                  )}
                  {list.map((i, idx) => {
                    const s = new Date(i.start), e = new Date(i.end);
                    const top = Math.max(0, (s.getHours() - 7 + s.getMinutes() / 60) * PX);
                    const h = Math.max(20, ((+e - +s) / 3600000) * PX - 2);
                    const overlap = list.filter((o) => +new Date(o.start) < +e && +new Date(o.end) > +s);
                    const w = 100 / overlap.length, left = overlap.indexOf(i) * w;
                    void idx;
                    return (
                      <button key={i.id} onClick={() => onOpen(i)} className="absolute overflow-hidden rounded-md px-1.5 py-1 text-left text-[11.5px] leading-tight text-white shadow-sm"
                        style={{ top, height: h, left: `calc(${left}% + 2px)`, width: `calc(${w}% - 4px)`, background: colorOf(i) }}>
                        <span className="block truncate font-semibold" title={i.description ?? undefined}>{i.title}</span>
                        <span className="block truncate opacity-85">{hhmm(s)}{i.location ? ` · ${i.location}` : ""}</span>
                      </button>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

function Month({ cursor, from, items, onNew, onOpen, onDay }: { cursor: Date; from: Date; items: CalItem[]; onNew: (d: Date) => void; onOpen: (i: CalItem) => void; onDay: (d: Date) => void }) {
  const days = Array.from({ length: 42 }, (_, i) => addDays(from, i));
  const today = ymd(new Date());
  return (
    <div className="overflow-hidden rounded-2xl border border-line bg-surface">
      <div className="grid grid-cols-7 border-b border-line text-center text-xs font-medium text-ink-3">{["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => <div key={d} className="py-1.5">{d}</div>)}</div>
      <div className="grid grid-cols-7">
        {days.map((d) => {
          const list = items.filter((i) => i.start.slice(0, 10) === ymd(d) || ymd(new Date(i.start)) === ymd(d));
          return (
            <div key={ymd(d)} onClick={() => onDay(d)} title="Open this day" className={cx("group min-h-28 cursor-pointer border-b border-r border-line p-1.5 hover:bg-surface-2/60", d.getMonth() !== cursor.getMonth() && "bg-surface-2/50")}>
              <div className="mb-1 flex items-center justify-between">
                <button onClick={(e) => { e.stopPropagation(); const t = new Date(d); t.setHours(9, 0, 0, 0); onNew(t); }} aria-label={`New event on ${d.toLocaleDateString("en-AU", { day: "numeric", month: "long" })}`}
                  className="rounded p-0.5 text-ink-3 opacity-0 hover:bg-surface hover:text-ink focus:opacity-100 group-hover:opacity-100"><Plus size={13} /></button>
                <span className={cx("rounded-full px-1.5 text-xs", ymd(d) === today ? "bg-brand font-bold text-white" : "text-ink-2")}>{d.getDate()}</span>
              </div>
              {list.slice(0, 4).map((i) => (
                <button key={i.id} onClick={(e) => { e.stopPropagation(); onOpen(i); }} title={isDone(i) ? `Completed: ${i.title}` : i.title}
                  className={cx("mb-0.5 flex w-full items-center gap-1 truncate rounded px-1 text-left text-[11.5px]", isDone(i) ? "text-white" : "hover:bg-surface")} style={isDone(i) ? { background: DONE_COLOR } : undefined}>
                  {isDone(i) ? <Check size={11} strokeWidth={3} className="shrink-0" /> : <span className="size-1.5 shrink-0 rounded-full" style={{ background: colorOf(i) }} />}
                  {!i.allDay && <span className="text-ink-3">{hhmm(new Date(i.start))}</span>}<span className="truncate">{i.title}</span>
                </button>
              ))}
              {list.length > 4 && <span className="text-[11px] text-ink-3">+{list.length - 4} more</span>}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function EventModal({ draft, onClose, onSaved }: { draft: Draft; onClose: () => void; onSaved: () => void }) {
  const ws = useWorkspace();
  const toast = useToast();
  const [f, setF] = useState(draft);
  const [leadQ, setLeadQ] = useState("");
  const [leads, setLeads] = useState<{ id: string; fullName: string; phone: string | null }[]>([]);
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setF((x) => ({ ...x, [k]: v }));
  useEffect(() => {
    if (!leadQ.trim() || (ws.me.perms.leads ?? 0) < 1) { setLeads([]); return; }
    const t = setTimeout(() => api<{ items: { id: string; fullName: string; phone: string | null }[] }>(`/api/contacts?q=${encodeURIComponent(leadQ)}&per=6`).then((r) => setLeads(r.items)).catch(() => {}), 150);
    return () => clearTimeout(t);
  }, [leadQ, ws.me.perms.leads]);

  const save = async () => {
    const start = f.allDay ? new Date(f.date + "T00:00:00") : new Date(`${f.date}T${f.start}:00`);
    const end = f.allDay ? new Date(f.date + "T23:59:00") : new Date(`${f.date}T${f.end}:00`);
    const body = { title: f.title, type: f.type, start: start.toISOString(), end: end.toISOString(), allDay: f.allDay, memberIds: f.memberIds, contactId: f.contactId, location: f.location, description: f.description, reminderMin: f.reminderMin === "" ? null : Number(f.reminderMin) };
    try { await api(f.id ? `/api/events/${f.id}` : "/api/events", { method: f.id ? "PATCH" : "POST", json: body }); toast(f.id ? "Event updated" : "Event added"); onSaved(); }
    catch (e) { toast((e as Error).message, "error"); }
  };
  const del = async () => { if (!f.id || !confirm("Delete this event?")) return; try { await api(`/api/events/${f.id}`, { method: "DELETE" }); onSaved(); } catch (e) { toast((e as Error).message, "error"); } };

  return (
    <Modal open onClose={onClose} title={f.id ? "Event" : "New event"} width={560}
      footer={<>{f.id && <Button variant="ghost" icon={<Trash2 size={14} />} onClick={del} className="mr-auto">Delete</Button>}<Button onClick={onClose}>Cancel</Button><Button variant="primary" disabled={!f.title.trim()} onClick={save}>{f.id ? "Save" : "Add event"}</Button></>}>
      <form className="grid gap-3 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); save(); }}>
        <div className="sm:col-span-2"><Input autoFocus placeholder="Title, e.g. Demo call with Ram Lal" value={f.title} onChange={(e) => set("title", e.target.value)} className="h-11 text-[15px]" /></div>
        <div><Label>Type</Label><Select value={f.type} onChange={(e) => set("type", e.target.value)}>{["meeting", "call", "follow_up", "reminder", "other"].map((k) => <option key={k} value={k}>{KIND[k].label}</option>)}</Select></div>
        <div><Label>Date</Label><Input type="date" value={f.date} onChange={(e) => set("date", e.target.value)} /></div>
        {!f.allDay && <>
          <div><Label>Starts</Label><Input type="time" value={f.start} onChange={(e) => set("start", e.target.value)} /></div>
          <div><Label>Ends</Label><Input type="time" value={f.end} onChange={(e) => set("end", e.target.value)} /></div>
        </>}
        <label className="flex items-center gap-2 text-sm sm:col-span-2"><Toggle checked={f.allDay} onChange={(v) => set("allDay", v)} label="All day" /> All day</label>
        <div><Label>Remind me</Label>
          <Select value={f.reminderMin} onChange={(e) => set("reminderMin", e.target.value)}>
            <option value="">No reminder</option>{[5, 10, 15, 30, 60, 1440].map((m) => <option key={m} value={m}>{m === 1440 ? "1 day before" : `${m} min before`}</option>)}
          </Select></div>
        <div><Label hint="room or meeting link">Where</Label>
          <div className="relative"><MapPin size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-3" /><Input className="pl-7" value={f.location} onChange={(e) => set("location", e.target.value)} /></div></div>
        <div className="sm:col-span-2"><Label hint={f.type === "follow_up" ? "sets the lead's next follow-up" : "optional"}>Lead</Label>
          {f.contactId ? (
            <div className="flex items-center justify-between rounded-lg border border-line px-3 py-2 text-sm"><span>{f.contactName ?? "Linked lead"}</span><button type="button" onClick={() => setF((x) => ({ ...x, contactId: null, contactName: null }))} className="text-ink-3 hover:text-ink">Remove</button></div>
          ) : (
            <div className="relative">
              <Input placeholder="Search leads by name or mobile" value={leadQ} onChange={(e) => setLeadQ(e.target.value)} />
              {leads.length > 0 && (
                <ul className="absolute inset-x-0 top-10 z-10 rounded-lg border border-line bg-surface shadow-pop">
                  {leads.map((l) => <li key={l.id}><button type="button" onClick={() => { setF((x) => ({ ...x, contactId: l.id, contactName: l.fullName })); setLeadQ(""); setLeads([]); }} className="block w-full px-3 py-2 text-left text-sm hover:bg-surface-2">{l.fullName} <span className="text-ink-3">{l.phone}</span></button></li>)}
                </ul>
              )}
            </div>
          )}
        </div>
        <div className="sm:col-span-2"><Label>Invite</Label>
          <div className="flex flex-wrap gap-1.5">
            {ws.team.filter((m) => m.id !== ws.me.id).map((m) => {
              const on = f.memberIds.includes(m.id);
              return (
                <button type="button" key={m.id} onClick={() => set("memberIds", on ? f.memberIds.filter((x) => x !== m.id) : [...f.memberIds, m.id])}
                  className={cx("flex items-center gap-1.5 rounded-full border py-0.5 pl-0.5 pr-2.5 text-[13px]", on ? "border-brand bg-brand-soft text-brand-ink" : "border-line text-ink-2")}>
                  <Avatar name={m.name} color={m.color} size={20} />{m.name}
                </button>
              );
            })}
          </div></div>
        <div className="sm:col-span-2"><Label hint="optional">Notes</Label>
          <textarea rows={3} value={f.description} onChange={(e) => set("description", e.target.value)} className="w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm outline-none focus:border-brand focus:ring-3 focus:ring-brand/15" /></div>
        <button hidden />
      </form>
    </Modal>
  );
}
