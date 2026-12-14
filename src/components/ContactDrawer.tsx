"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowRightLeft, CalendarClock, Check, Copy, Mail, MailCheck, MailWarning, MessageSquareText, Minus, MoreHorizontal,
  Phone, PhoneCall, Plus, RefreshCw, Send, Sparkles, Trash2, UserPlus, X, Zap,
} from "lucide-react";
import { Avatar, Button, IconButton, Label, Modal, SourceMark, StagePill, api, cx, hueFor, notifyChanged, useToast } from "./ui";
import { EditableField } from "./EditableField";
import { useContactPanel, useFmt, useOutcomeReasons, useWorkspace } from "./workspace";
import { useDraft } from "./draft";
import {
  BEST_TIME, CALL_OUTCOMES, CLOSED_STAGES, SOURCES, STAGES, WHEN_TO_START, stageColor,
} from "@/lib/constants";
import { relTime, toDateInput } from "@/lib/format";
import type { ContactDetail } from "@/lib/queries";
import type { SyncRules } from "@/db/schema";
import { LeadCalls, LeadFiles, LeadInbox } from "./LeadExtras";

type Tab = "activity" | "notes" | "emails" | "inbox" | "calls" | "files" | "sync";
type Template = { id: string; name: string; triggerStage: string | null; enabled: boolean };
type SettingsLite = { syncRules: SyncRules; emailEnabled: boolean };

export function ContactDrawer() {
  const { current, close } = useContactPanel();
  const [data, setData] = useState<ContactDetail | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (id: string) => {
    setError(null);
    try { setData(await api<ContactDetail>(`/api/contacts/${id}`)); }
    catch (e) { setError((e as Error).message); }
  }, []);

  useEffect(() => {
    if (current) { if (data?.id !== current) setData(null); load(current); }
    else setData(null);
  }, [current]); // eslint-disable-line

  useEffect(() => {
    if (!current) return;
    const k = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !document.querySelector('[role="dialog"][aria-modal="true"]')) close();
    };
    window.addEventListener("keydown", k);
    document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", k); document.body.style.overflow = ""; };
  }, [current, close]);

  if (!current) return null;
  return (
    <div className="fixed inset-0 z-[60] flex justify-end bg-[rgb(10_14_22/0.38)] anim-fade" onMouseDown={close}>
      <div
        role="dialog"
        aria-label="Contact details"
        className="anim-drawer flex h-full w-full max-w-[1040px] flex-col bg-canvas shadow-drawer md:rounded-l-2xl md:border-l md:border-line"
        onMouseDown={(e) => e.stopPropagation()}
      >
        {error ? (
          <div className="flex h-full flex-col items-center justify-center gap-3 p-8 text-center">
            <p className="font-semibold">{error}</p>
            <Button onClick={close}>Close</Button>
          </div>
        ) : !data ? (
          <DrawerSkeleton onClose={close} />
        ) : (
          <ContactView key={data.id} c={data} onChange={setData} onClose={close} />
        )}
      </div>
    </div>
  );
}

function DrawerSkeleton({ onClose }: { onClose: () => void }) {
  return (
    <div className="p-6">
      <div className="mb-6 flex justify-between"><div className="h-10 w-64 animate-pulse rounded-lg bg-line" /><IconButton label="Close" onClick={onClose}><X size={18} /></IconButton></div>
      <div className="mb-6 h-12 animate-pulse rounded-xl bg-line" />
      <div className="grid gap-4 md:grid-cols-[380px_1fr]"><div className="h-96 animate-pulse rounded-2xl bg-line" /><div className="h-96 animate-pulse rounded-2xl bg-line" /></div>
    </div>
  );
}

function ContactView({ c, onChange, onClose }: { c: ContactDetail; onChange: (c: ContactDetail) => void; onClose: () => void }) {
  const toast = useToast();
  const fmt = useFmt();
  const ws = useWorkspace();
  const { team } = ws;
  const outcomes = useOutcomeReasons(c.outcomeReason);
  const [tab, setTab] = useState<Tab>("activity");
  const [calling, setCalling] = useState(false);
  const [confirmStage, setConfirmStage] = useState<string | null>(null);
  const [menu, setMenu] = useState(false);
  const [templates, setTemplates] = useState<Template[]>([]);
  const [settings, setSettings] = useState<SettingsLite | null>(null);

  useEffect(() => {
    api<Template[]>("/api/templates").then(setTemplates).catch(() => {});
    api<SettingsLite>("/api/settings").then(setSettings).catch(() => {});
  }, []);

  const patch = async (p: Record<string, unknown>, msg?: string) => {
    try {
      const next = await api<ContactDetail>(`/api/contacts/${c.id}`, { method: "PATCH", json: p });
      onChange(next);
      notifyChanged();
      if (msg) toast(msg);
    } catch (e) {
      toast((e as Error).message, "error");
      throw e;
    }
  };

  const setStage = (stage: string) => {
    if (stage === c.stage) return;
    if (CLOSED_STAGES.includes(stage)) setConfirmStage(stage);
    else patch({ stage }, `Moved to ${stage}`);
  };

  const remove = async () => {
    if (!confirm(`Delete ${c.fullName}? This removes their notes and history too.`)) return;
    await api(`/api/contacts/${c.id}`, { method: "DELETE" });
    notifyChanged();
    toast("Lead deleted");
    onClose();
  };

  const copy = (v: string) => { navigator.clipboard.writeText(v); toast("Copied"); };
  const due = c.nextFollowUp && !CLOSED_STAGES.includes(c.stage);
  const custom = Object.entries((c.customFields ?? {}) as Record<string, string>);

  return (
    <>
      {/* Header */}
      <div className="border-b border-line bg-surface px-5 pb-4 pt-4 md:rounded-tl-2xl md:px-7">
        <div className="flex items-start gap-4">
          <Avatar name={c.fullName} color={hueFor(c.fullName)} size={52} className="mt-0.5 text-lg" />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="truncate text-[22px] font-semibold tracking-tight">{c.fullName}</h2>
              <StagePill stage={c.stage} />
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-ink-2">
              <span className="inline-flex items-center gap-1.5"><SourceMark source={c.source} size={15} />{c.enquirySource || c.source}</span>
              {c.phone && (
                <button onClick={() => copy(c.phone!)} className="inline-flex items-center gap-1 hover:text-ink tnum" title="Copy mobile">
                  <Phone size={13} />{c.phone}<Copy size={11} className="opacity-50" />
                </button>
              )}
              {c.email && (
                <button onClick={() => copy(c.email!)} className="inline-flex min-w-0 items-center gap-1 hover:text-ink" title="Copy email">
                  <Mail size={13} /><span className="truncate">{c.email}</span>
                </button>
              )}
              <span>Added {fmt.dateTime(c.createdAt)}</span>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            {c.phone && (
              <a href={`tel:${c.phone}`} className="hidden h-9 items-center gap-1.5 rounded-lg border border-line bg-surface px-3 text-sm font-medium hover:bg-surface-2 sm:inline-flex">
                <Phone size={15} /> Call
              </a>
            )}
            <Button variant="primary" icon={<PhoneCall size={15} />} onClick={() => setCalling(true)}>Log call</Button>
            <div className="relative">
              <IconButton label="More actions" onClick={() => setMenu((m) => !m)}><MoreHorizontal size={18} /></IconButton>
              {menu && (
                <div className="anim-pop absolute right-0 top-10 z-10 w-48 overflow-hidden rounded-xl border border-line bg-surface p-1 shadow-pop" onMouseLeave={() => setMenu(false)}>
                  {c.email && (
                    <a href={`mailto:${c.email}`} className="flex items-center gap-2 rounded-lg px-2.5 py-2 text-sm hover:bg-surface-2"><Send size={14} /> Write an email</a>
                  )}
                  <button onClick={remove} className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-sm text-danger hover:bg-surface-2"><Trash2 size={14} /> Delete lead</button>
                </div>
              )}
            </div>
            <IconButton label="Close" onClick={onClose}><X size={19} /></IconButton>
          </div>
        </div>

        <StageTrack stage={c.stage} onPick={setStage} />
      </div>

      {/* Body */}
      <div className="grid min-h-0 flex-1 grid-cols-1 overflow-y-auto md:grid-cols-[400px_1fr] md:overflow-hidden">
        <div className="border-line bg-surface md:overflow-y-auto md:border-r">
          {/* Pulse: the four numbers callers check before dialling */}
          <div className="grid grid-cols-2 gap-px border-b border-line bg-line">
            <div className="bg-surface px-5 py-3.5">
              <p className="text-xs text-ink-2">Call attempts</p>
              <div className="mt-1 flex items-center gap-2">
                <span className="text-2xl font-semibold tracking-tight tnum">{c.callAttempts}</span>
                <div className="ml-auto flex gap-1">
                  <IconButton label="Remove a call" className="size-7 border border-line" onClick={() => patch({ callAttempts: Math.max(0, c.callAttempts - 1) })}><Minus size={13} /></IconButton>
                  <IconButton label="Add a call" className="size-7 border border-line" onClick={() => patch({ callAttempts: c.callAttempts + 1, recentContactAt: new Date().toISOString() })}><Plus size={13} /></IconButton>
                </div>
              </div>
            </div>
            <div className="bg-surface px-5 py-3.5">
              <p className="text-xs text-ink-2">Next follow-up</p>
              <FollowUpPicker
                value={c.nextFollowUp as unknown as string | null}
                closed={CLOSED_STAGES.includes(c.stage)}
                onPick={(v) => patch({ nextFollowUp: v }, v ? "Follow-up set" : "Follow-up cleared")}
              />
            </div>
            <div className="bg-surface px-5 py-3">
              <p className="text-xs text-ink-2">Recent contact</p>
              <p className="mt-0.5 text-[13.5px] font-medium tnum">{c.recentContactAt ? fmt.dateTime(c.recentContactAt) : "Not contacted yet"}</p>
            </div>
            <div className="bg-surface px-5 py-3">
              <p className="text-xs text-ink-2">Stage updated</p>
              <p className="mt-0.5 text-[13.5px] font-medium tnum">{fmt.dateTime(c.stageUpdatedAt)}</p>
            </div>
          </div>

          <Section title="Lead">
            <EditableField label="Outcome reason" kind="select" options={outcomes} value={c.outcomeReason} onSave={(v) => patch({ outcomeReason: v })} />
            <EditableField label="Owner" kind="select" options={team.map((m) => ({ value: m.id, label: m.name }))} value={c.ownerId}
              display={c.owner ? <span className="inline-flex items-center gap-1.5"><Avatar name={c.owner.name} color={c.owner.color} size={18} />{c.owner.name}</span> : undefined}
              onSave={(v) => patch({ ownerId: v }, "Owner updated")} />
            {(() => { const opts = ws.masters.filter((m) => m.kind === "course" && m.active).map((m) => m.name); return opts.length
              ? <EditableField label="Course" kind="select" options={[...new Set([...(c.course ? [c.course] : []), ...opts])]} value={c.course} onSave={(v) => patch({ course: v })} />
              : <EditableField label="Course" value={c.course} onSave={(v) => patch({ course: v })} />; })()}
            <EditableField label="When to start" kind="select" options={WHEN_TO_START} value={c.whenToStart} onSave={(v) => patch({ whenToStart: v })} />
            <EditableField label="Best time to call" kind="select" options={BEST_TIME} value={c.bestTimeToCall} onSave={(v) => patch({ bestTimeToCall: v })} />
            <EditableField label="Campus" value={c.campus} onSave={(v) => patch({ campus: v })} />
          </Section>

          <Section title="Contact">
            <EditableField label="Full name" value={c.fullName} onSave={(v) => patch({ fullName: v })} />
            <EditableField label="Mobile" kind="tel" value={c.phone} mono onSave={(v) => patch({ phone: v })} />
            <EditableField label="Email" kind="email" value={c.email} onSave={(v) => patch({ email: v })} />
            <EditableField label="Location" value={c.location} onSave={(v) => patch({ location: v })} />
            <div className="grid grid-cols-[132px_1fr] items-center gap-3 px-2 py-1.5">
              <span className="text-[13px] text-ink-2">Email opt-out</span>
              <label className="inline-flex items-center gap-2 text-[13.5px]">
                <input type="checkbox" className="size-4 accent-[var(--brand)]" checked={c.emailOptOut} onChange={(e) => patch({ emailOptOut: e.target.checked })} />
                {c.emailOptOut ? "No automatic emails" : "Receives stage emails"}
              </label>
            </div>
            <TagEditor tags={c.tags} onSave={(tags) => patch({ tags })} />
            <EditableField label="Description" kind="textarea" value={c.description} onSave={(v) => patch({ description: v })} />
          </Section>

          <Section title="Where they came from">
            <EditableField label="Source" kind="select" options={SOURCES} value={c.source} onSave={(v) => patch({ source: v })} />
            {(() => { const opts = ws.masters.filter((m) => m.kind === "lead_source" && m.active).map((m) => m.name); return opts.length
              ? <EditableField label="Enquiry source" kind="select" options={[...new Set([...(c.enquirySource ? [c.enquirySource] : []), ...opts])]} value={c.enquirySource} onSave={(v) => patch({ enquirySource: v })} />
              : <EditableField label="Enquiry source" value={c.enquirySource} onSave={(v) => patch({ enquirySource: v })} />; })()}
            <EditableField label="Ad campaign" value={c.adCampaign} onSave={(v) => patch({ adCampaign: v })} />
            <EditableField label="Ad set" value={c.adSet} onSave={(v) => patch({ adSet: v })} />
            <EditableField label="Ad name" value={c.adName} onSave={(v) => patch({ adName: v })} />
            <EditableField label="Lead form" value={c.formName} onSave={(v) => patch({ formName: v })} />
            <EditableField label="Meta lead ID" value={c.metaLeadId} mono onSave={(v) => patch({ metaLeadId: v })} />
            <EditableField label="Google click ID" value={c.gclid} mono onSave={(v) => patch({ gclid: v })} />
            {c.googleLeadId && (
              <div className="grid grid-cols-[132px_1fr] gap-3 px-2 py-1.5 text-[13.5px]"><span className="text-[13px] text-ink-2">Google lead ID</span><span className="break-all tnum">{c.googleLeadId}</span></div>
            )}
          </Section>

          {custom.length > 0 && (
            <Section title="Form answers">
              {custom.map(([k, v]) => (
                <div key={k} className="grid grid-cols-[132px_1fr] gap-3 px-2 py-1.5 text-[13.5px]"><span className="text-[13px] text-ink-2">{k}</span><span>{v}</span></div>
              ))}
            </Section>
          )}
        </div>

        {/* Right: tabs */}
        <div className="flex min-h-[420px] flex-col md:min-h-0">
          <div className="flex gap-1 border-b border-line bg-surface px-4 pt-2 md:px-6">
            {([
              ["activity", "Timeline", c.activities.length],
              ["notes", "Notes", c.notes.length],
              ["inbox", "Email", 0],
              ["calls", "Calls", 0],
              ["files", "Files", 0],
              ["emails", "Auto emails", c.emails.length],
              ["sync", "Ad sync", c.syncEvents.length],
            ] as [Tab, string, number][]).filter(([k]) => (k !== "inbox" || (ws.me.perms.email ?? 0) > 0) && (k !== "calls" || (ws.me.perms.calls ?? 0) > 0) && (k !== "files" || (ws.me.perms.documents ?? 0) > 0)).map(([k, label, n]) => (
              <button
                key={k}
                onClick={() => setTab(k)}
                className={cx(
                  "relative -mb-px flex items-center gap-1.5 border-b-2 px-3 pb-2.5 pt-1.5 text-sm transition-colors",
                  tab === k ? "border-brand font-semibold text-ink" : "border-transparent text-ink-2 hover:text-ink",
                )}
              >
                {label}
                {n > 0 && <span className="rounded-full bg-surface-2 px-1.5 text-[11px] text-ink-2 ring-1 ring-line tnum">{n}</span>}
              </button>
            ))}
          </div>
          <div className="flex-1 overflow-y-auto px-4 py-4 md:px-6">
            {tab === "activity" && <Timeline c={c} />}
            {tab === "notes" && <Notes c={c} onAdded={() => api<ContactDetail>(`/api/contacts/${c.id}`).then(onChange)} />}
            {tab === "emails" && <Emails c={c} />}
            {tab === "inbox" && <LeadInbox contactId={c.id} email={c.email} />}
            {tab === "calls" && <LeadCalls contactId={c.id} />}
            {tab === "files" && <LeadFiles contactId={c.id} />}
            {tab === "sync" && <SyncTab c={c} onRetry={() => api<ContactDetail>(`/api/contacts/${c.id}`).then(onChange)} />}
          </div>
        </div>
      </div>

      <LogCallModal open={calling} onClose={() => setCalling(false)} c={c} onDone={(next) => { onChange(next); notifyChanged(); }} />
      <CloseStageModal
        stage={confirmStage}
        c={c}
        templates={templates}
        settings={settings}
        onCancel={() => setConfirmStage(null)}
        onConfirm={async (stage, outcomeReason) => {
          setConfirmStage(null);
          await patch({ stage, outcomeReason }, stage === "Enrolled" ? "Marked as enrolled" : "Marked as not interested");
        }}
      />
    </>
  );
}

/* ------------------ Stage track ------------------ */
function StageTrack({ stage, onPick }: { stage: string; onPick: (s: string) => void }) {
  const open = STAGES.filter((s) => !CLOSED_STAGES.includes(s.key));
  const idx = open.findIndex((s) => s.key === stage);
  const closed = CLOSED_STAGES.includes(stage);
  return (
    <div className="mt-4 flex flex-col gap-2 lg:flex-row lg:items-stretch">
      <div className="flex min-w-0 flex-1 overflow-hidden rounded-xl border border-line">
        {open.map((s, i) => {
          const done = !closed && i < idx;
          const here = s.key === stage;
          return (
            <button
              key={s.key}
              onClick={() => onPick(s.key)}
              title={s.hint}
              className={cx(
                "relative flex min-w-0 flex-1 items-center justify-center gap-1.5 border-r border-line px-2 py-2 text-[12.5px] transition-colors last:border-r-0",
                here ? "font-semibold text-white" : done ? "bg-brand-softer text-brand-ink hover:bg-brand-soft" : "bg-surface text-ink-2 hover:bg-surface-2 hover:text-ink",
              )}
              style={here ? { background: s.color } : undefined}
            >
              {done && <Check size={12} className="shrink-0" />}
              <span className="truncate">{s.key}</span>
            </button>
          );
        })}
      </div>
      <div className="flex gap-2">
        <button
          onClick={() => onPick("Enrolled")}
          className={cx(
            "flex flex-1 items-center justify-center gap-1.5 rounded-xl border px-3.5 py-2 text-[12.5px] font-semibold transition-colors lg:flex-none",
            stage === "Enrolled" ? "border-transparent bg-[#16A34A] text-white" : "border-line bg-surface text-[#15803D] hover:bg-green-50 dark:text-green-400 dark:hover:bg-green-950/30",
          )}
        >
          <Sparkles size={14} /> Enrolled
        </button>
        <button
          onClick={() => onPick("Not interested")}
          className={cx(
            "flex flex-1 items-center justify-center gap-1.5 rounded-xl border px-3.5 py-2 text-[12.5px] font-semibold transition-colors lg:flex-none",
            stage === "Not interested" ? "border-transparent bg-ink-2 text-white" : "border-line bg-surface text-ink-2 hover:bg-surface-2",
          )}
        >
          Not interested
        </button>
      </div>
    </div>
  );
}

/* ------------------ Follow-up picker ------------------ */
function FollowUpPicker({ value, closed, onPick }: { value: string | null; closed: boolean; onPick: (v: string | null) => void }) {
  const fmt = useFmt();
  const [open, setOpen] = useState(false);
  const plus = (days: number) => { const d = new Date(); d.setDate(d.getDate() + days); d.setHours(10, 0, 0, 0); return d.toISOString(); };
  const nextMonday = () => { const d = new Date(); d.setDate(d.getDate() + ((8 - d.getDay()) % 7 || 7)); d.setHours(10, 0, 0, 0); return d.toISOString(); };
  const overdue = !closed && fmt.overdue(value);
  const today = !closed && fmt.today(value);
  return (
    <div className="relative mt-1">
      <button onClick={() => setOpen((o) => !o)} className={cx("flex items-center gap-1.5 text-left", overdue ? "text-danger" : today ? "text-warn" : "")}>
        <CalendarClock size={16} />
        <span className="text-[15px] font-semibold tnum">{value ? fmt.date(value) : "Not set"}</span>
        {value && <span className="text-xs font-normal text-ink-3">{overdue ? "overdue" : today ? "today" : relTime(value)}</span>}
      </button>
      {open && (
        <div className="anim-pop absolute left-0 top-8 z-20 w-60 rounded-xl border border-line bg-surface p-2 shadow-pop">
          <div className="grid grid-cols-2 gap-1">
            {[["Today", plus(0)], ["Tomorrow", plus(1)], ["In 2 days", plus(2)], ["In 3 days", plus(3)], ["Next Monday", nextMonday()], ["In a week", plus(7)]].map(([l, v]) => (
              <button key={l} onClick={() => { onPick(v); setOpen(false); }} className="rounded-lg px-2 py-1.5 text-left text-[13px] hover:bg-surface-2">{l}</button>
            ))}
          </div>
          <input
            type="date"
            defaultValue={toDateInput(value)}
            onChange={(e) => { if (e.target.value) { onPick(new Date(e.target.value + "T10:00:00").toISOString()); setOpen(false); } }}
            className="mt-2 h-8 w-full rounded-lg border border-line bg-surface px-2 text-[13px]"
          />
          {value && <button onClick={() => { onPick(null); setOpen(false); }} className="mt-1.5 w-full rounded-lg px-2 py-1.5 text-left text-[13px] text-danger hover:bg-surface-2">Clear follow-up</button>}
        </div>
      )}
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="border-b border-line px-3 py-3">
      <h3 className="px-2 pb-1 text-[13px] font-semibold text-ink">{title}</h3>
      {children}
    </section>
  );
}

function TagEditor({ tags, onSave }: { tags: string[]; onSave: (t: string[]) => Promise<unknown> }) {
  const [draft, setDraft] = useState("");
  const add = () => { const t = draft.trim(); if (t && !tags.includes(t)) onSave([...tags, t]); setDraft(""); };
  return (
    <div className="grid grid-cols-[132px_1fr] items-start gap-3 px-2 py-1.5">
      <span className="pt-1 text-[13px] text-ink-2">Tags</span>
      <div className="flex flex-wrap items-center gap-1.5">
        {tags.map((t) => (
          <span key={t} className="inline-flex items-center gap-1 rounded-md bg-surface-2 px-2 py-0.5 text-xs ring-1 ring-line">
            {t}
            <button aria-label={`Remove ${t}`} onClick={() => onSave(tags.filter((x) => x !== t))} className="text-ink-3 hover:text-danger"><X size={11} /></button>
          </span>
        ))}
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(); } }}
          onBlur={add}
          placeholder="Add tag"
          className="h-6 w-20 bg-transparent text-xs outline-none placeholder:text-ink-3"
        />
      </div>
    </div>
  );
}

/* ------------------ Tabs ------------------ */
const ACT_ICON: Record<string, React.ComponentType<{ size?: number }>> = {
  created: UserPlus, call: PhoneCall, stage: ArrowRightLeft, field: RefreshCw, email: Mail, sync: Zap, note: MessageSquareText,
};

function Timeline({ c }: { c: ContactDetail }) {
  const fmt = useFmt();
  if (!c.activities.length) return <p className="text-sm text-ink-2">Nothing has happened on this lead yet.</p>;
  return (
    <ol className="relative">
      {c.activities.map((a, i) => {
        const Icon = ACT_ICON[a.type] ?? RefreshCw;
        const tint = a.type === "stage" ? stageColor(a.title.replace("Stage changed to ", "")) : a.type === "email" ? "#0EA5E9" : a.type === "sync" ? "#8B5CF6" : a.type === "call" ? "var(--brand)" : "var(--ink-3)";
        return (
          <li key={a.id} className="relative flex gap-3 pb-4">
            {i < c.activities.length - 1 && <span className="absolute left-[13px] top-7 bottom-0 w-px bg-line" />}
            <span className="relative z-10 flex size-[27px] shrink-0 items-center justify-center rounded-full bg-surface ring-1 ring-line" style={{ color: tint }}>
              <Icon size={13} />
            </span>
            <div className="min-w-0 flex-1 pt-0.5">
              <p className="text-[13.5px]"><span className="font-medium">{a.title}</span></p>
              {a.detail && <p className="mt-0.5 whitespace-pre-line text-[13px] text-ink-2">{a.detail}</p>}
              <p className="mt-0.5 text-xs text-ink-3">{a.actor} · {fmt.dateTime(a.createdAt)}</p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

function Notes({ c, onAdded }: { c: ContactDetail; onAdded: () => void }) {
  const [body, setBody, clearBody] = useDraft(`lead-note:${c.id}`);   // kept if they leave before saving it
  const [saving, setSaving] = useState(false);
  const toast = useToast();
  const fmt = useFmt();
  const add = async () => {
    if (!body.trim()) return;
    setSaving(true);
    try { await api(`/api/contacts/${c.id}/notes`, { method: "POST", json: { body } }); clearBody(); onAdded(); }
    catch (e) { toast((e as Error).message, "error"); }
    finally { setSaving(false); }
  };
  const del = async (id: string) => { await api(`/api/contacts/${c.id}/notes?noteId=${id}`, { method: "DELETE" }); onAdded(); };
  return (
    <div>
      <div className="rounded-xl border border-line bg-surface focus-within:border-brand focus-within:ring-3 focus-within:ring-brand/15">
        <textarea
          value={body}
          onChange={(e) => setBody(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) add(); }}
          rows={3}
          placeholder="What happened on the call? (Ctrl+Enter to save)"
          className="w-full resize-none rounded-xl bg-transparent px-3.5 py-3 text-sm outline-none placeholder:text-ink-3"
        />
        <div className="flex justify-end px-2 pb-2"><Button size="sm" variant="primary" onClick={add} disabled={saving || !body.trim()}>Save note</Button></div>
      </div>
      <ul className="mt-4 flex flex-col gap-2.5">
        {c.notes.map((n) => (
          <li key={n.id} className="group rounded-xl border border-line bg-surface px-4 py-3">
            <div className="flex items-center gap-2 text-xs text-ink-3">
              <span className="font-medium text-ink-2">{n.author}</span>· {fmt.dateTime(n.createdAt)}
              <button onClick={() => del(n.id)} className="ml-auto opacity-0 hover:text-danger group-hover:opacity-100" aria-label="Delete note"><Trash2 size={13} /></button>
            </div>
            <p className="mt-1 whitespace-pre-line text-sm">{n.body}</p>
          </li>
        ))}
        {!c.notes.length && <p className="text-sm text-ink-2">No notes yet. Notes you add while logging a call also land here.</p>}
      </ul>
    </div>
  );
}

function Emails({ c }: { c: ContactDetail }) {
  const fmt = useFmt();
  const [openId, setOpenId] = useState<string | null>(null);
  if (!c.emails.length)
    return <p className="text-sm text-ink-2">No emails yet. Moving this lead to Enrolled or Not interested sends the matching template from Settings → Emails.</p>;
  return (
    <ul className="flex flex-col gap-2.5">
      {c.emails.map((e) => (
        <li key={e.id} className="rounded-xl border border-line bg-surface">
          <button onClick={() => setOpenId(openId === e.id ? null : e.id)} className="flex w-full items-start gap-3 px-4 py-3 text-left">
            {e.status === "sent" ? <MailCheck size={17} className="mt-0.5 text-ok" /> : e.status === "failed" ? <MailWarning size={17} className="mt-0.5 text-danger" /> : <Mail size={17} className="mt-0.5 text-ink-3" />}
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">{e.subject}</p>
              <p className="text-xs text-ink-3">{e.template} · to {e.to} · {fmt.dateTime(e.createdAt)}</p>
              {e.error && <p className="mt-1 text-xs text-warn">{e.error}</p>}
            </div>
            <span className={cx("rounded-full px-2 py-0.5 text-[11px] font-medium capitalize", e.status === "sent" ? "bg-green-500/10 text-ok" : e.status === "failed" ? "bg-red-500/10 text-danger" : "bg-surface-2 text-ink-2")}>
              {e.status === "preview" ? "Not sent" : e.status}
            </span>
          </button>
          {openId === e.id && <pre className="whitespace-pre-wrap border-t border-line px-4 py-3 font-sans text-[13px] text-ink-2">{e.body}</pre>}
        </li>
      ))}
    </ul>
  );
}

function SyncTab({ c, onRetry }: { c: ContactDetail; onRetry: () => void }) {
  const fmt = useFmt();
  const toast = useToast();
  const retry = async (id: string) => {
    const r = await api<{ status: string; error?: string }>(`/api/sync/${id}`, { method: "POST" });
    toast(r.status === "sent" ? "Pushed" : r.error || "Still not sent", r.status === "sent" ? "ok" : "error");
    onRetry();
  };
  return (
    <div>
      <p className="mb-3 text-sm text-ink-2">
        When this lead reaches a stage set up in Settings → Integrations, the result is sent back to {c.source === "Google" ? "Google Ads" : c.source === "Meta" ? "Meta" : "the ad platform it came from"} so campaigns learn which leads enrol.
      </p>
      {!c.syncEvents.length ? (
        <div className="rounded-xl border border-dashed border-line-strong px-4 py-6 text-center text-sm text-ink-2">Nothing sent back yet.</div>
      ) : (
        <ul className="flex flex-col gap-2.5">
          {c.syncEvents.map((e) => (
            <li key={e.id} className="flex items-start gap-3 rounded-xl border border-line bg-surface px-4 py-3">
              <SourceMark source={e.platform === "meta" ? "Meta" : "Google"} size={20} />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium">{e.platform === "meta" ? `Event “${e.eventName}”` : `Conversion action ${e.eventName}`} <span className="font-normal text-ink-3">for stage {e.stage}</span></p>
                <p className="text-xs text-ink-3">{fmt.dateTime(e.updatedAt)} · {e.attempts} attempt{e.attempts === 1 ? "" : "s"}</p>
                {e.error && <p className="mt-1 text-xs text-warn">{e.error}</p>}
              </div>
              <span className={cx("rounded-full px-2 py-0.5 text-[11px] font-medium capitalize", e.status === "sent" ? "bg-green-500/10 text-ok" : e.status === "failed" ? "bg-red-500/10 text-danger" : "bg-amber-500/10 text-warn")}>
                {e.status === "skipped" ? "Waiting" : e.status}
              </span>
              {e.status !== "sent" && <Button size="sm" onClick={() => retry(e.id)} icon={<RefreshCw size={13} />}>Retry</Button>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/* ------------------ Modals ------------------ */
function LogCallModal({ open, onClose, c, onDone }: { open: boolean; onClose: () => void; c: ContactDetail; onDone: (c: ContactDetail) => void }) {
  const [choice, setChoice] = useState<number | null>(null);
  const [note, setNote, clearNote] = useDraft(`lead-call-note:${c.id}`);   // kept if the pad is closed before saving
  const [follow, setFollow] = useState("");
  const [saving, setSaving] = useState(false);
  const toast = useToast();

  useEffect(() => { if (open) { setChoice(null); setFollow(""); } }, [open]);

  const pickOutcome = (i: number) => {
    setChoice(i);
    const days = CALL_OUTCOMES[i].followUpDays;
    if (days === null) setFollow("");
    else { const d = new Date(); d.setDate(d.getDate() + days); setFollow(toDateInput(d)); }
  };

  const save = async () => {
    setSaving(true);
    try {
      const o = choice !== null ? CALL_OUTCOMES[choice] : null;
      const next = await api<ContactDetail>(`/api/contacts/${c.id}/call`, {
        method: "POST",
        json: {
          label: o?.label, stage: o?.stage, outcomeReason: o?.outcome, note,
          nextFollowUp: follow ? new Date(follow + "T10:00:00").toISOString() : o && o.followUpDays === null ? null : undefined,
        },
      });
      clearNote();
      onDone(next);
      toast(`Call #${next.callAttempts} logged`);
      onClose();
    } catch (e) { toast((e as Error).message, "error"); }
    finally { setSaving(false); }
  };

  const o = choice !== null ? CALL_OUTCOMES[choice] : null;
  return (
    <Modal
      open={open}
      onClose={onClose}
      width={520}
      title={<span>Log call #{c.callAttempts + 1} <span className="font-normal text-ink-3">with {c.firstName || c.fullName}</span></span>}
      footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="primary" onClick={save} disabled={saving}>{saving ? "Saving…" : "Save call"}</Button></>}
    >
      <Label>How did it go?</Label>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {CALL_OUTCOMES.map((x, i) => (
          <button
            key={x.label}
            onClick={() => pickOutcome(i)}
            className={cx(
              "flex flex-col items-start gap-1 rounded-xl border px-3 py-2.5 text-left transition-colors",
              choice === i ? "border-brand bg-brand-soft" : "border-line hover:border-line-strong hover:bg-surface-2",
            )}
          >
            <span className="size-2 rounded-full" style={{ background: stageColor(x.stage) }} />
            <span className="text-[13.5px] font-medium">{x.label}</span>
          </button>
        ))}
      </div>
      {o && (
        <p className="mt-2.5 text-xs text-ink-2">
          Moves the lead to <b>{o.stage}</b>{o.outcome ? <> with outcome <b>{o.outcome}</b></> : null}.
          {CLOSED_STAGES.includes(o.stage) && " The matching email and ad-platform update will go out."}
        </p>
      )}
      <label className="mt-4 block">
        <Label hint="Optional">Note</Label>
        <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} placeholder="Asked about weekend classes, call back after 5pm…"
          className="w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm outline-none focus:border-brand focus:ring-3 focus:ring-brand/15" />
      </label>
      <label className="mt-3 block">
        <Label hint={o?.followUpDays === null ? "Closed leads don't need one" : undefined}>Next follow-up</Label>
        <input type="date" value={follow} onChange={(e) => setFollow(e.target.value)}
          className="h-9 w-full rounded-lg border border-line bg-surface px-3 text-sm outline-none focus:border-brand" />
      </label>
    </Modal>
  );
}

function CloseStageModal({ stage, c, templates, settings, onCancel, onConfirm }: {
  stage: string | null; c: ContactDetail; templates: Template[]; settings: SettingsLite | null;
  onCancel: () => void; onConfirm: (stage: string, outcome: string) => void;
}) {
  const [outcome, setOutcome] = useState("");
  const outcomeOptions = useOutcomeReasons(outcome);
  useEffect(() => {
    if (!stage) return;
    setOutcome(stage === "Enrolled" ? "Enrolled" : c.outcomeReason && c.outcomeReason !== "Enrolled" && c.outcomeReason !== "No answer" ? c.outcomeReason : "Not interested");
  }, [stage]); // eslint-disable-line

  const effects = useMemo(() => {
    if (!stage) return [];
    const out: { tone: "ok" | "warn"; text: string }[] = [];
    const t = templates.find((x) => x.triggerStage === stage && x.enabled);
    if (!t) out.push({ tone: "warn", text: "No email is set up for this stage." });
    else if (!c.email) out.push({ tone: "warn", text: `“${t.name}” can't be sent — this lead has no email.` });
    else if (c.emailOptOut) out.push({ tone: "warn", text: `“${t.name}” won't be sent — they opted out of email.` });
    else out.push({ tone: settings?.emailEnabled ? "ok" : "warn", text: settings?.emailEnabled ? `Sends “${t.name}” to ${c.email}` : `Saves “${t.name}” as a draft — email sending is off in Settings` });
    const rule = settings?.syncRules?.[stage];
    const plat = c.source === "Meta" || c.metaLeadId ? "meta" : c.source === "Google" || c.gclid ? "google" : null;
    if (plat && rule?.[plat]) out.push({ tone: "ok", text: `Reports “${rule[plat]}” back to ${plat === "meta" ? "Meta" : "Google Ads"}` });
    else if (plat) out.push({ tone: "warn", text: `No ${plat === "meta" ? "Meta" : "Google Ads"} event is mapped to this stage.` });
    return out;
  }, [stage, templates, settings, c]);

  return (
    <Modal
      open={!!stage}
      onClose={onCancel}
      title={stage === "Enrolled" ? `Mark ${c.firstName || c.fullName} as enrolled` : `Mark ${c.firstName || c.fullName} as not interested`}
      footer={<><Button variant="ghost" onClick={onCancel}>Cancel</Button><Button variant="primary" onClick={() => stage && onConfirm(stage, outcome)}>{stage === "Enrolled" ? "Mark as enrolled" : "Mark as not interested"}</Button></>}
    >
      <label className="block">
        <Label>Outcome reason</Label>
        <select value={outcome} onChange={(e) => setOutcome(e.target.value)} className="h-9 w-full rounded-lg border border-line bg-surface px-2.5 text-sm">
          {outcomeOptions.map((o) => <option key={o}>{o}</option>)}
        </select>
      </label>
      <p className="mb-2 mt-4 text-[13px] font-medium">This will also</p>
      <ul className="flex flex-col gap-1.5">
        {effects.map((e) => (
          <li key={e.text} className="flex items-start gap-2 text-[13px]">
            <span className={cx("mt-1.5 size-1.5 shrink-0 rounded-full", e.tone === "ok" ? "bg-ok" : "bg-warn")} />
            <span className={e.tone === "ok" ? "text-ink" : "text-ink-2"}>{e.text}</span>
          </li>
        ))}
        <li className="flex items-start gap-2 text-[13px] text-ink"><span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-ok" />Clears the next follow-up date</li>
      </ul>
    </Modal>
  );
}
