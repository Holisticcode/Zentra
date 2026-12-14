"use client";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowDown, ArrowUp, ChevronDown, ChevronLeft, ChevronRight, Download, Search, Trash2, Upload, X } from "lucide-react";
import { Avatar, Button, Card, Empty, SourceMark, StagePill, api, cx, hueFor, notifyChanged, useOnChanged, useToast } from "@/components/ui";
import { useContactPanel, useFmt, useOutcomeReasons, useWorkspace } from "@/components/workspace";
import { CLOSED_STAGES, SOURCES, STAGE_KEYS, stageColor } from "@/lib/constants";
import type { ContactRow } from "@/lib/queries";

const VIEWS: { key: string; label: string; q: Record<string, string> }[] = [
  { key: "all", label: "All leads", q: {} },
  { key: "today", label: "Due today", q: { followup: "today" } },
  { key: "overdue", label: "Overdue", q: { followup: "overdue" } },
  { key: "uncalled", label: "Not called", q: { followup: "uncalled" } },
  { key: "week", label: "New this week", q: { created: "week" } },
];
const FILTER_KEYS = ["q", "stage", "outcome", "source", "owner", "followup", "created"];
const FILTER_LABEL: Record<string, Record<string, string>> = {
  followup: { today: "Follow-up due today", overdue: "Follow-up overdue", due: "Due now", upcoming: "Upcoming follow-up", open: "In follow-up", uncalled: "Not called yet" },
  created: { today: "Created today", week: "Created this week", month: "Created this month", "30d": "Last 30 days", "enrolled-month": "Enrolled this month" },
};

export function ContactsView() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const fmt = useFmt();
  const toast = useToast();
  const panel = useContactPanel();
  const ws = useWorkspace();
  const outcomeReasons = useOutcomeReasons();
  const { team } = ws;
  const [data, setData] = useState<{ items: ContactRow[]; total: number; page: number; per: number } | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [q, setQ] = useState(params.get("q") ?? "");

  const filterQS = useMemo(() => {
    const p = new URLSearchParams();
    for (const k of [...FILTER_KEYS, "sort", "dir", "page", "per"]) { const v = params.get(k); if (v) p.set(k, v); }
    return p.toString();
  }, [params]);

  const load = useCallback(() => {
    api<typeof data>(`/api/contacts?${filterQS}`).then((d) => setData(d)).catch((e) => toast(e.message, "error"));
  }, [filterQS, toast]);
  useEffect(() => { load(); setSelected(new Set()); }, [load]);
  useOnChanged(load);

  const setParams = (patch: Record<string, string | null>, resetPage = true) => {
    const p = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(patch)) { if (v) p.set(k, v); else p.delete(k); }
    if (resetPage) p.delete("page");
    router.replace(`${pathname}?${p.toString()}`, { scroll: false });
  };

  // debounce search box into URL
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    const t = setTimeout(() => setParams({ q: q.trim() || null }), 250);
    return () => clearTimeout(t);
  }, [q]); // eslint-disable-line

  const activeView = VIEWS.find((v) => {
    const keys = FILTER_KEYS.filter((k) => params.get(k));
    const vk = Object.keys(v.q);
    return keys.length === vk.length && vk.every((k) => params.get(k) === v.q[k]);
  })?.key;

  const sort = params.get("sort") ?? "createdAt";
  const dir = params.get("dir") ?? "desc";
  const sortBy = (key: string) => setParams({ sort: key, dir: sort === key && dir === "desc" ? "asc" : "desc" }, false);

  const all = data?.items ?? [];
  const allChecked = all.length > 0 && all.every((c) => selected.has(c.id));
  const toggle = (id: string) => setSelected((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  const bulk = async (body: Record<string, unknown>, msg: string) => {
    try {
      await api("/api/contacts/bulk", { method: "POST", json: { ids: [...selected], ...body } });
      toast(msg); setSelected(new Set()); notifyChanged();
    } catch (e) { toast((e as Error).message, "error"); }
  };

  const page = data?.page ?? 1, per = data?.per ?? 50, total = data?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / per));
  const chips = FILTER_KEYS.filter((k) => k !== "q" && params.get(k));

  return (
    <div className="mx-auto flex max-w-[1600px] flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[26px] font-semibold tracking-tight">Contacts</h1>
          <p className="text-sm text-ink-2 tnum">{data ? `${total} lead${total === 1 ? "" : "s"}` : "Loading…"}</p>
        </div>
        <div className="flex gap-2">
          {(ws.me.role === "owner" || (ws.me.perms.cfg_leadimport ?? 0) >= 2) && <Link href="/settings?tab=import"><Button icon={<Upload size={15} />}>Upload leads</Button></Link>}
          <a href={`/api/contacts/export?${filterQS}`}><Button icon={<Download size={15} />}>Export</Button></a>
        </div>
      </div>

      <div className="flex gap-1 overflow-x-auto border-b border-line">
        {VIEWS.map((v) => (
          <button key={v.key}
            onClick={() => { const p = new URLSearchParams(v.q); if (params.get("sort")) p.set("sort", sort); if (params.get("dir")) p.set("dir", dir); router.replace(`${pathname}?${p}`); setQ(""); }}
            className={cx("-mb-px whitespace-nowrap border-b-2 px-3 pb-2.5 text-sm", activeView === v.key ? "border-brand font-semibold" : "border-transparent text-ink-2 hover:text-ink")}>
            {v.label}
          </button>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full sm:w-72">
          <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-3" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, mobile, email, campaign"
            className="h-9 w-full rounded-lg border border-line bg-surface pl-9 pr-3 text-sm outline-none placeholder:text-ink-3 focus:border-brand focus:ring-3 focus:ring-brand/15" />
        </div>
        <MultiFilter label="Stage" options={STAGE_KEYS} value={params.get("stage")} onChange={(v) => setParams({ stage: v })} dot />
        <MultiFilter label="Source" options={SOURCES} value={params.get("source")} onChange={(v) => setParams({ source: v })} />
        <SingleFilter label="Outcome" options={[["none", "No outcome yet"], ...outcomeReasons.map((o) => [o, o] as [string, string])]} value={params.get("outcome")} onChange={(v) => setParams({ outcome: v })} />
        <SingleFilter label="Owner" options={[["none", "Unassigned"], ...team.map((m) => [m.id, m.name] as [string, string])]} value={params.get("owner")} onChange={(v) => setParams({ owner: v })} />
        {chips.filter((k) => k === "followup" || k === "created").map((k) => (
          <span key={k} className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-brand-soft px-2.5 text-[13px] font-medium text-brand-ink">
            {FILTER_LABEL[k][params.get(k)!] ?? params.get(k)}
            <button aria-label="Remove filter" onClick={() => setParams({ [k]: null })}><X size={13} /></button>
          </span>
        ))}
        {chips.length > 0 && <button onClick={() => { router.replace(pathname); setQ(""); }} className="text-[13px] text-ink-2 hover:text-ink">Clear all</button>}
      </div>

      {selected.size > 0 && (
        <div className="anim-pop sticky top-16 z-10 flex flex-wrap items-center gap-2 rounded-xl bg-ink px-4 py-2.5 text-sm text-surface shadow-pop">
          <b className="tnum">{selected.size} selected</b>
          <span className="mx-1 h-4 w-px bg-surface/25" />
          <select className="h-8 rounded-lg bg-surface/10 px-2 text-[13px] text-surface outline-none" defaultValue="" onChange={(e) => { if (e.target.value) bulk({ patch: { stage: e.target.value } }, `Moved to ${e.target.value}`); e.target.value = ""; }}>
            <option value="" disabled>Move to stage…</option>
            {STAGE_KEYS.map((s) => <option key={s} value={s} className="text-ink">{s}</option>)}
          </select>
          <select className="h-8 rounded-lg bg-surface/10 px-2 text-[13px] text-surface outline-none" defaultValue="" onChange={(e) => { if (e.target.value) bulk({ patch: { ownerId: e.target.value } }, "Owner updated"); e.target.value = ""; }}>
            <option value="" disabled>Assign to…</option>
            {team.map((m) => <option key={m.id} value={m.id} className="text-ink">{m.name}</option>)}
          </select>
          <button className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2 text-[13px] text-red-300 hover:bg-surface/10" onClick={() => { if (confirm(`Delete ${selected.size} leads? This can't be undone.`)) bulk({ action: "delete" }, "Leads deleted"); }}>
            <Trash2 size={14} /> Delete
          </button>
          <button className="ml-auto text-[13px] text-surface/70 hover:text-surface" onClick={() => setSelected(new Set())}>Clear selection</button>
        </div>
      )}

      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1180px] border-collapse text-[13.5px]">
            <thead>
              <tr className="border-b border-line bg-surface-2 text-left text-xs text-ink-2">
                <th className="w-10 px-3 py-2.5">
                  <input type="checkbox" aria-label="Select all" className="size-4 accent-[var(--brand)]" checked={allChecked}
                    onChange={() => setSelected(allChecked ? new Set() : new Set(all.map((c) => c.id)))} />
                </th>
                <Th k="fullName" sort={sort} dir={dir} onSort={sortBy}>Contact name</Th>
                <th className="px-3 py-2.5 font-medium">Mobile</th>
                <Th k="createdAt" sort={sort} dir={dir} onSort={sortBy}>Created</Th>
                <Th k="stage" sort={sort} dir={dir} onSort={sortBy}>Lead stage</Th>
                <Th k="nextFollowUp" sort={sort} dir={dir} onSort={sortBy}>Next follow-up</Th>
                <Th k="outcomeReason" sort={sort} dir={dir} onSort={sortBy}>Outcome reason</Th>
                <Th k="recentContactAt" sort={sort} dir={dir} onSort={sortBy}>Recent contact</Th>
                <th className="px-3 py-2.5 font-medium">Owner</th>
                <th className="px-3 py-2.5 font-medium">Email</th>
                <Th k="callAttempts" sort={sort} dir={dir} onSort={sortBy} right>Calls</Th>
              </tr>
            </thead>
            <tbody>
              {!data && Array.from({ length: 8 }).map((_, i) => (
                <tr key={i} className="border-b border-line"><td colSpan={11} className="px-3 py-3"><div className="h-5 animate-pulse rounded bg-line" /></td></tr>
              ))}
              {all.map((c) => {
                const closed = CLOSED_STAGES.includes(c.stage);
                const od = !closed && fmt.overdue(c.nextFollowUp);
                const td = !closed && fmt.today(c.nextFollowUp);
                return (
                  <tr key={c.id} onClick={() => panel.open(c.id)}
                    className={cx("cursor-pointer border-b border-line last:border-b-0 hover:bg-surface-2", selected.has(c.id) && "bg-brand-softer", panel.current === c.id && "bg-brand-soft")}>
                    <td className="px-3 py-2" onClick={(e) => e.stopPropagation()}>
                      <input type="checkbox" aria-label={`Select ${c.fullName}`} className="size-4 accent-[var(--brand)]" checked={selected.has(c.id)} onChange={() => toggle(c.id)} />
                    </td>
                    <td className="px-3 py-2">
                      <span className="flex items-center gap-2.5">
                        <Avatar name={c.fullName} color={hueFor(c.fullName)} size={28} />
                        <span className="whitespace-nowrap font-medium">{c.fullName}</span>
                        <SourceMark source={c.source} size={14} />
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-3 py-2 tnum text-ink-2">{c.phone}</td>
                    <td className="whitespace-nowrap px-3 py-2 tnum text-ink-2">{fmt.dateTime(c.createdAt)}</td>
                    <td className="px-3 py-2"><StagePill stage={c.stage} /></td>
                    <td className={cx("whitespace-nowrap px-3 py-2 tnum", od ? "font-medium text-danger" : td ? "font-medium text-warn" : closed ? "text-ink-3" : "")}>
                      {closed ? "—" : c.nextFollowUp ? (td ? "Today" : fmt.date(c.nextFollowUp)) : "—"}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2 text-ink-2">{c.outcomeReason ?? <span className="text-ink-3">—</span>}</td>
                    <td className="whitespace-nowrap px-3 py-2 tnum text-ink-2">{c.recentContactAt ? fmt.dateTime(c.recentContactAt) : <span className="text-ink-3">Never</span>}</td>
                    <td className="px-3 py-2">{c.owner ? <span className="flex items-center gap-1.5 whitespace-nowrap"><Avatar name={c.owner.name} color={c.owner.color} size={20} />{c.owner.name}</span> : <span className="text-ink-3">Unassigned</span>}</td>
                    <td className="max-w-[220px] truncate px-3 py-2 text-ink-2">{c.email}</td>
                    <td className="px-3 py-2 text-right tnum">{c.callAttempts}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {data && all.length === 0 && (
          <Empty title="No leads match these filters" action={<Button onClick={() => { router.replace(pathname); setQ(""); }}>Clear filters</Button>}>
            Try a different view, or clear the filters to see everyone.
          </Empty>
        )}
        {data && total > 0 && (
          <div className="flex items-center justify-between border-t border-line px-4 py-2.5 text-[13px] text-ink-2">
            <span className="tnum">{(page - 1) * per + 1}–{Math.min(page * per, total)} of {total}</span>
            <div className="flex items-center gap-2">
              <select value={per} onChange={(e) => setParams({ per: e.target.value })} className="h-8 rounded-lg border border-line bg-surface px-2">
                {[25, 50, 100, 200].map((n) => <option key={n} value={n}>{n} per page</option>)}
              </select>
              <Button size="sm" variant="ghost" disabled={page <= 1} onClick={() => setParams({ page: String(page - 1) }, false)} aria-label="Previous page"><ChevronLeft size={16} /></Button>
              <span className="tnum">{page} / {pages}</span>
              <Button size="sm" variant="ghost" disabled={page >= pages} onClick={() => setParams({ page: String(page + 1) }, false)} aria-label="Next page"><ChevronRight size={16} /></Button>
            </div>
          </div>
        )}
      </Card>
    </div>
  );
}

function Th({ k, sort, dir, onSort, children, right }: { k: string; sort: string; dir: string; onSort: (k: string) => void; children: React.ReactNode; right?: boolean }) {
  const active = sort === k;
  return (
    <th className={cx("px-3 py-2.5 font-medium", right && "text-right")} aria-sort={active ? (dir === "asc" ? "ascending" : "descending") : undefined}>
      <button onClick={() => onSort(k)} className={cx("inline-flex items-center gap-1 whitespace-nowrap hover:text-ink", active && "text-ink")}>
        {children}
        {active && (dir === "asc" ? <ArrowUp size={12} /> : <ArrowDown size={12} />)}
      </button>
    </th>
  );
}

function useClickAway(open: boolean, close: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const h = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) close(); };
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, [open, close]);
  return ref;
}

function MultiFilter({ label, options, value, onChange, dot }: { label: string; options: string[]; value: string | null; onChange: (v: string | null) => void; dot?: boolean }) {
  const [open, setOpen] = useState(false);
  const ref = useClickAway(open, () => setOpen(false));
  const sel = value ? value.split(",") : [];
  const toggle = (o: string) => {
    const next = sel.includes(o) ? sel.filter((x) => x !== o) : [...sel, o];
    onChange(next.length ? next.join(",") : null);
  };
  return (
    <div className="relative" ref={ref}>
      <button onClick={() => setOpen((o) => !o)} className={cx("inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-[13px]", sel.length ? "border-brand bg-brand-softer text-brand-ink font-medium" : "border-line bg-surface text-ink-2 hover:text-ink")}>
        {label}{sel.length ? `: ${sel.length === 1 ? sel[0] : sel.length}` : ""}<ChevronDown size={14} />
      </button>
      {open && (
        <div className="anim-pop absolute left-0 top-10 z-30 w-56 rounded-xl border border-line bg-surface p-1 shadow-pop">
          {options.map((o) => (
            <label key={o} className="flex cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-[13px] hover:bg-surface-2">
              <input type="checkbox" className="size-4 accent-[var(--brand)]" checked={sel.includes(o)} onChange={() => toggle(o)} />
              {dot && <span className="size-2 rounded-full" style={{ background: stageColor(o) }} />}
              {o}
            </label>
          ))}
          {sel.length > 0 && <button onClick={() => onChange(null)} className="mt-1 w-full rounded-lg px-2.5 py-1.5 text-left text-[13px] text-ink-2 hover:bg-surface-2">Clear</button>}
        </div>
      )}
    </div>
  );
}

function SingleFilter({ label, options, value, onChange }: { label: string; options: [string, string][]; value: string | null; onChange: (v: string | null) => void }) {
  const current = options.find((o) => o[0] === value)?.[1];
  return (
    <label className={cx("relative inline-flex h-9 items-center rounded-lg border text-[13px]", value ? "border-brand bg-brand-softer font-medium text-brand-ink" : "border-line bg-surface text-ink-2")}>
      <span className="pointer-events-none flex items-center gap-1.5 px-3">{label}{current ? `: ${current}` : ""}<ChevronDown size={14} /></span>
      <select aria-label={label} value={value ?? ""} onChange={(e) => onChange(e.target.value || null)} className="absolute inset-0 cursor-pointer opacity-0">
        <option value="">Any {label.toLowerCase()}</option>
        {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    </label>
  );
}
