"use client";
// Issues for one project at a time: this company's projects, or projects shared with you from another
// company or from Taskboard. Everything below works the same for both; the server decides who may change what.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ArrowDown, ArrowUp, Check, MessageSquare, Plus, Settings2, Share2, Trash2, X } from "lucide-react";
import { Button, Input, Label, Modal, Select, api, cx, useToast } from "@/components/ui";
import { useWorkspace } from "@/components/workspace";

type Status = { id: string; name: string; color: string; done: boolean; ownerOnly: boolean };
type Issue = {
  id: string; n: number; title: string; ownerRemarks: string | null; teamRemarks: string | null; dueDate: string | null;
  statusId: string | null; assignee: string | null; assigneeName: string | null; raisedBy: string | null; raisedByName: string;
  completedAt: string | null; createdAt: string; updatedAt: string; events: number;
  can: { edit: string[]; final: boolean; delete: boolean };
};
type Board = {
  project: { id: string; code: string | null; name: string; clientName: string | null; startDate: string | null; endDate: string | null; status: string; ownerName: string | null };
  statuses: Status[]; issues: Issue[]; counts: Record<string, number>; overdue: number; total: number;
  people: { ref: string; name: string }[]; side: "team" | "shared"; me: string; app?: string;
  can: { add: boolean; share: boolean; statuses: boolean; final: boolean };
};
type Shared = { key: string; id: string; status: string; project: string; code: string | null; company: string; invitedBy: string; at: string; app: string };
type Overview = { own: { id: string; code: string | null; name: string; open: number }[]; canIssues: boolean; shared: Shared[]; remoteError: string | null };

const today = () => new Date().toLocaleDateString("en-CA");
const fmt = (d: string | null) => (d ? new Date(d + "T00:00:00").toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" }) : "");
const when = (d: string) => new Date(d).toLocaleString("en-AU", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

export function IssuesView() {
  const ws = useWorkspace();
  const toast = useToast();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [ov, setOv] = useState<Overview | null>(null);
  const [key, setKey] = useState(params.get("p") ?? "");
  const [show, setShow] = useState<"open" | "completed" | "all">("open");
  const [who, setWho] = useState("");
  const [only, setOnly] = useState<string | null>(null);   // a status card clicked
  const [board, setBoard] = useState<Board | null>(null);
  const [loading, setLoading] = useState(false);
  const [modal, setModal] = useState<"share" | "statuses" | null>(null);
  const [openIssue, setOpenIssue] = useState<string | null>(params.get("issue"));
  const newRow = useRef<HTMLInputElement>(null);

  const loadOv = useCallback(() => api<Overview>("/api/issues").then((o) => {
    setOv(o);
    setKey((k) => k || (o.own[0] ? `p:${o.own[0].id}` : o.shared.find((s) => s.status === "accepted")?.key ?? ""));
  }).catch((e) => toast(e.message, "error")), [toast]);
  useEffect(() => { loadOv(); }, [loadOv]);

  const load = useCallback(() => {
    if (!key) { setBoard(null); return; }
    setLoading(true);
    api<Board>(`/api/issues/board?p=${encodeURIComponent(key)}&show=${show}`).then(setBoard).catch((e) => { toast(e.message, "error"); setBoard(null); }).finally(() => setLoading(false));
  }, [key, show, toast]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { const t = setInterval(load, 60_000); return () => clearInterval(t); }, [load]);

  const choose = (k: string) => {
    setKey(k); setOnly(null); setWho("");
    const p = new URLSearchParams(params.toString()); p.set("p", k); p.delete("issue"); p.delete("requests");
    router.replace(`${pathname}?${p}`, { scroll: false });
  };

  const act = async (action: string, id: string | null, data: Record<string, unknown> = {}) => {
    try { const r = await api<Record<string, unknown>>(`/api/issues/board?p=${encodeURIComponent(key)}`, { method: "POST", json: { action, id, data } }); return r; }
    catch (e) { toast((e as Error).message, "error"); load(); return null; }
  };
  const patch = async (i: Issue, data: Record<string, unknown>) => {
    setBoard((b) => b && { ...b, issues: b.issues.map((x) => (x.id === i.id ? { ...x, ...data } as Issue : x)) });
    if (await act("update", i.id, data)) load();
  };
  const respond = async (s: Shared, accept: boolean) => {
    try {
      await api("/api/issues/respond", { method: "POST", json: { key: s.key, accept } });
      toast(accept ? `${s.project} added to your issues` : "Request declined");
      await loadOv(); if (accept) choose(s.key);
    } catch (e) { toast((e as Error).message, "error"); }
  };

  const requests = ov?.shared.filter((s) => s.status === "pending") ?? [];
  const sharedIn = ov?.shared.filter((s) => s.status === "accepted") ?? [];
  const current = sharedIn.find((s) => s.key === key);
  const status = (id: string | null) => board?.statuses.find((s) => s.id === id);
  const shown = useMemo(() => (board?.issues ?? []).filter((i) => {
    if (only === "overdue") { if (!(i.dueDate && i.dueDate < today() && !status(i.statusId)?.done)) return false; }
    else if (only && i.statusId !== only) return false;
    if (who === "me") return i.assignee === board?.me;
    if (who === "none") return !i.assignee;
    return !who || i.assignee === who;
  }), [board, only, who]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="mx-auto flex max-w-[1500px] flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="max-w-3xl">
          <h1 className="flex items-center gap-2.5 text-[26px] font-semibold tracking-tight"><span className="h-7 w-1.5 rounded-full bg-gradient-to-b from-emerald-500 to-amber-400" />Issues</h1>
          <p className="text-sm text-ink-2">Issues for each project, from your team and from anyone you share a project with. Whoever works on an issue moves it along; only the project&apos;s owner (or whoever raised it) marks it Completed.</p>
        </div>
        <div className="flex items-center gap-2">
          {board?.can.statuses && board.side === "team" && <Button icon={<Settings2 size={15} />} onClick={() => setModal("statuses")}>Statuses</Button>}
          {board?.can.share && (
            <button onClick={() => setModal("share")} title="Share this project's issues" aria-label="Share this project's issues"
              className="grid size-10 place-items-center rounded-xl border-2 border-brand/70 bg-surface text-ink hover:bg-brand-soft"><Share2 size={17} /></button>
          )}
          {board?.can.add && <Button variant="primary" icon={<Plus size={16} />} onClick={() => newRow.current?.focus()}>Add issue</Button>}
        </div>
      </div>

      {requests.length > 0 && (
        <section aria-label="Requests" className="flex flex-col gap-2">
          {requests.map((s) => (
            <div key={s.key} className="flex flex-wrap items-center gap-3 rounded-2xl border border-brand/40 bg-brand-soft/60 px-4 py-3">
              <Share2 size={17} className="shrink-0 text-brand-ink" />
              <p className="min-w-0 flex-1 text-[14px]"><strong>{s.invitedBy}</strong> ({s.company}{s.app === "Taskboard" ? ", Taskboard" : ""}) shared the issues for <strong>{s.code ? `${s.code} · ` : ""}{s.project}</strong> with you.</p>
              <Button size="sm" onClick={() => respond(s, false)}>Decline</Button>
              <Button size="sm" variant="primary" icon={<Check size={14} />} onClick={() => respond(s, true)}>Accept</Button>
            </div>
          ))}
        </section>
      )}

      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-72 flex-1 basis-80"><Label>Project</Label>
          <Select value={key} onChange={(e) => choose(e.target.value)} className="h-11">
            {!key && <option value="">Choose a project</option>}
            {ov && ov.own.length > 0 && <optgroup label={ws.companyName}>{ov.own.map((p) => <option key={p.id} value={`p:${p.id}`}>{p.code ? `${p.code} · ` : ""}{p.name}{p.open ? ` (${p.open} open)` : ""}</option>)}</optgroup>}
            {sharedIn.length > 0 && <optgroup label="Shared with you">{sharedIn.map((s) => <option key={s.key} value={s.key}>{s.code ? `${s.code} · ` : ""}{s.project} ({s.company}{s.app === "Taskboard" ? ", Taskboard" : ""})</option>)}</optgroup>}
          </Select></div>
        <div className="w-52"><Label>Show</Label>
          <Select value={show} onChange={(e) => { setShow(e.target.value as "open"); setOnly(null); }} className="h-11">
            <option value="open">Open (not completed)</option><option value="completed">Completed</option><option value="all">All</option>
          </Select></div>
        <div className="w-52"><Label>Assigned to</Label>
          <Select value={who} onChange={(e) => setWho(e.target.value)} className="h-11">
            <option value="">Anyone</option><option value="me">Me</option><option value="none">Not assigned</option>
            {board?.people.filter((p) => p.ref !== board.me).map((p) => <option key={p.ref} value={p.ref}>{p.name}</option>)}
          </Select></div>
      </div>
      {ov?.remoteError && <p className="text-[13px] text-amber-700 dark:text-amber-400">Projects shared from Taskboard couldn&apos;t be loaded: {ov.remoteError}</p>}

      {ov && !key && (
        <p className="rounded-2xl border border-dashed border-line-strong px-6 py-14 text-center text-sm text-ink-2">
          {ov.canIssues ? "No projects yet. Create one on the Projects page, then raise its issues here." : "Nothing is shared with you yet. When someone shares a project's issues with you, the request appears here."}
        </p>
      )}

      {board && (
        <>
          {board.side === "shared" && (
            <p className="rounded-xl bg-surface-2 px-4 py-2.5 text-[13.5px] text-ink-2">
              Shared with you{current ? <> by <strong className="text-ink">{current.invitedBy}</strong> from {current.company}{current.app === "Taskboard" ? " (Taskboard)" : ""}</> : null}.
              You can raise issues, move their status and add your remarks and comments. The owner marks an issue Completed once they&apos;ve checked it.
            </p>
          )}
          <div className="flex flex-wrap gap-2" role="group" aria-label="Filter by status">
            {board.statuses.map((s) => (
              <button key={s.id} onClick={() => setOnly(only === s.id ? null : s.id)} aria-pressed={only === s.id}
                className={cx("min-w-[7.5rem] flex-1 rounded-xl border bg-surface px-3.5 py-2.5 text-left transition-colors", only === s.id ? "border-brand ring-2 ring-brand/20" : "border-line hover:border-line-strong")}>
                <span className="block text-[22px] font-semibold leading-none tnum">{board.counts[s.id] ?? 0}</span>
                <span className="mt-1 flex items-center gap-1.5 whitespace-nowrap text-[12.5px] text-ink-2"><span className="size-2 rounded-full" style={{ background: s.color }} />{s.name}</span>
              </button>
            ))}
            <button onClick={() => setOnly(only === "overdue" ? null : "overdue")} aria-pressed={only === "overdue"}
              className={cx("min-w-[7.5rem] flex-1 rounded-xl border bg-surface px-3.5 py-2.5 text-left", only === "overdue" ? "border-brand ring-2 ring-brand/20" : "border-line hover:border-line-strong")}>
              <span className={cx("block text-[22px] font-semibold leading-none tnum", board.overdue ? "text-danger" : "")}>{board.overdue}</span>
              <span className="mt-1 block text-[12.5px] text-ink-2">Overdue</span>
            </button>
          </div>

          <div className="overflow-x-auto rounded-2xl border border-line bg-surface">
            <table className="w-full min-w-[1280px] table-fixed text-left text-[14px]">
              <thead className="border-b border-line bg-surface-2/60 text-[12.5px] font-semibold text-ink-2">
                <tr>
                  <th className="w-[72px] px-4 py-3">Issue</th><th className="px-2">Description</th><th className="w-[17%] px-2">Owner remarks</th><th className="w-40 px-2">End date</th>
                  <th className="w-[17%] px-2">Team remarks</th><th className="w-44 px-2">Status</th><th className="w-44 px-2">Assigned to</th><th className="w-20 px-2"><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {board.can.add && <NewIssue board={board} inputRef={newRow} onAdd={async (d) => { const r = await act("add", null, d); if (r) { load(); loadOv(); } return !!r; }} />}
                {shown.map((i) => (
                  <IssueRow key={i.id} i={i} board={board} status={status(i.statusId)} onPatch={(d) => patch(i, d)} onOpen={() => setOpenIssue(i.id)}
                    onDelete={async () => { if (confirm(`Delete issue #${i.n}?`) && await act("delete", i.id)) { load(); loadOv(); } }} />
                ))}
                {!shown.length && (
                  <tr><td colSpan={8} className="px-4 py-10 text-center text-[13.5px] text-ink-2">
                    {loading ? "Loading…" : board.total ? "No issues match these filters." : "No issues yet. Type one in the row above."}
                  </td></tr>
                )}
              </tbody>
            </table>
          </div>
        </>
      )}

      {modal === "share" && board && <ShareModal projectId={board.project.id} name={board.project.name} onClose={() => setModal(null)} />}
      {modal === "statuses" && board && <StatusesModal list={board.statuses} onClose={() => setModal(null)} onSaved={() => { setModal(null); load(); }} />}
      {openIssue && board && <IssueDrawer pkey={key} issue={board.issues.find((i) => i.id === openIssue) ?? null} id={openIssue} onClose={() => setOpenIssue(null)} onChanged={load} />}
    </div>
  );
}

// ------------------------------------------------------------------ rows
const cell = "w-full rounded-lg border border-transparent bg-transparent px-2 py-1.5 text-[14px] outline-none hover:border-line focus:border-brand focus:bg-surface focus:ring-3 focus:ring-brand/15 disabled:hover:border-transparent";

/** A text cell that saves when you leave it (or press Enter) if it changed. */
function EditText({ value, can, onSave, label, multiline }: { value: string | null; can: boolean; onSave: (v: string) => void; label: string; multiline?: boolean }) {
  const [v, setV] = useState(value ?? "");
  useEffect(() => setV(value ?? ""), [value]);
  if (!can) return <p className={cx("whitespace-pre-wrap px-2 py-1.5", !value && "text-ink-3")}>{value || "—"}</p>;
  const commit = () => { if (v.trim() !== (value ?? "").trim()) onSave(v); };
  return multiline
    ? <textarea aria-label={label} value={v} rows={1} style={{ fieldSizing: "content" } as React.CSSProperties} onChange={(e) => setV(e.target.value)} onBlur={commit}
        onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); (e.target as HTMLTextAreaElement).blur(); } }} className={cx(cell, "max-h-40 min-h-9 resize-none leading-snug")} placeholder="Add…" />
    : <input aria-label={label} value={v} onChange={(e) => setV(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()} className={cell} placeholder="Add…" />;
}

function StatusSelect({ value, statuses, final, can, onChange }: { value: string | null; statuses: Status[]; final: boolean; can: boolean; onChange: (v: string) => void }) {
  const s = statuses.find((x) => x.id === value);
  return (
    <div className="flex items-center gap-1.5 px-1">
      <span className="size-2.5 shrink-0 rounded-full" style={{ background: s?.color ?? "#94A3B8" }} />
      <Select aria-label="Status" value={value ?? ""} disabled={!can || (!!s?.ownerOnly && !final)} onChange={(e) => onChange(e.target.value)} className="!h-9 text-[13.5px]">
        {statuses.map((x) => <option key={x.id} value={x.id} disabled={x.ownerOnly && !final}>{x.name}{x.ownerOnly && !final ? " (owner)" : ""}</option>)}
      </Select>
    </div>
  );
}

function IssueRow({ i, board, status, onPatch, onOpen, onDelete }: { i: Issue; board: Board; status?: Status; onPatch: (d: Record<string, unknown>) => void; onOpen: () => void; onDelete: () => void }) {
  const can = (k: string) => i.can.edit.includes(k);
  const late = i.dueDate && i.dueDate < today() && !status?.done;
  return (
    <tr className={cx("align-top", status?.done && "bg-surface-2/40")}>
      <td className="px-4 py-3">
        <span className="font-mono text-[13px] font-semibold">#{i.n}</span>
        <span className="mt-0.5 block text-[11.5px] text-ink-3" title={`Raised by ${i.raisedByName}, ${when(i.createdAt)}`}>{i.raisedByName.split(" ")[0]}</span>
      </td>
      <td className="px-2 py-1.5"><EditText value={i.title} can={can("title")} label={`Issue #${i.n}`} multiline onSave={(v) => v.trim() && onPatch({ title: v })} /></td>
      <td className="px-2 py-1.5"><EditText value={i.ownerRemarks} can={can("ownerRemarks")} label="Owner remarks" multiline onSave={(v) => onPatch({ ownerRemarks: v })} /></td>
      <td className="px-2 py-1.5">
        {can("dueDate")
          ? <Input type="date" aria-label="End date" value={i.dueDate ?? ""} onChange={(e) => onPatch({ dueDate: e.target.value })} className={cx("!h-9 text-[13.5px]", late && "!text-danger")} />
          : <p className={cx("px-2 py-1.5", late ? "font-medium text-danger" : !i.dueDate && "text-ink-3")}>{fmt(i.dueDate) || "—"}</p>}
        {late && <span className="block px-2 text-[11.5px] text-danger">Overdue</span>}
      </td>
      <td className="px-2 py-1.5"><EditText value={i.teamRemarks} can={can("teamRemarks")} label="Team remarks" multiline onSave={(v) => onPatch({ teamRemarks: v })} /></td>
      <td className="px-2 py-1.5"><StatusSelect value={i.statusId} statuses={board.statuses} final={i.can.final} can={can("statusId")} onChange={(v) => onPatch({ statusId: v })} /></td>
      <td className="px-2 py-1.5">
        {can("assignee")
          ? <Select aria-label="Assigned to" value={i.assignee ?? ""} onChange={(e) => onPatch({ assignee: e.target.value || null })} className="!h-9 text-[13.5px]">
              <option value="">Not assigned</option>{board.people.map((p) => <option key={p.ref} value={p.ref}>{p.name}</option>)}
              {i.assignee && !board.people.some((p) => p.ref === i.assignee) && <option value={i.assignee}>{i.assigneeName}</option>}
            </Select>
          : <p className={cx("px-2 py-1.5", !i.assigneeName && "text-ink-3")}>{i.assigneeName ?? "Not assigned"}</p>}
      </td>
      <td className="px-2 py-1.5">
        <div className="flex justify-end gap-0.5">
          <button onClick={onOpen} className="inline-flex h-8 items-center gap-1 rounded-lg px-2 text-[12.5px] text-ink-2 hover:bg-surface-2 hover:text-ink" aria-label={`History and comments for #${i.n}`} title="History and comments">
            <MessageSquare size={14} />{i.events > 1 ? i.events - 1 : ""}
          </button>
          {i.can.delete && <button onClick={onDelete} className="grid size-8 place-items-center rounded-lg text-ink-3 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/10" aria-label={`Delete #${i.n}`} title="Delete"><Trash2 size={14} /></button>}
        </div>
      </td>
    </tr>
  );
}

function NewIssue({ board, inputRef, onAdd }: { board: Board; inputRef: React.RefObject<HTMLInputElement | null>; onAdd: (d: Record<string, unknown>) => Promise<boolean> }) {
  const first = board.statuses.find((s) => !s.done)?.id ?? "";
  const blank = { title: "", ownerRemarks: "", dueDate: "", teamRemarks: "", statusId: first, assignee: "" };
  const [f, setF] = useState(blank);
  const [busy, setBusy] = useState(false);
  useEffect(() => setF((x) => ({ ...x, statusId: x.statusId || first })), [first]);
  const team = board.side === "team";
  const add = async () => {
    if (!f.title.trim() || busy) return;
    setBusy(true);
    const d: Record<string, unknown> = { title: f.title, dueDate: f.dueDate || null, teamRemarks: f.teamRemarks, statusId: f.statusId };
    if (team) { d.ownerRemarks = f.ownerRemarks; d.assignee = f.assignee || null; }
    if (await onAdd(d)) { setF({ ...blank, statusId: first }); inputRef.current?.focus(); }
    setBusy(false);
  };
  const box = "!h-9 text-[13.5px]";
  return (
    <tr className="bg-brand-soft/30 align-top">
      <td className="px-4 py-3 text-[13px] font-semibold text-ink-2">New</td>
      <td className="px-2 py-1.5"><Input ref={inputRef} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} onKeyDown={(e) => e.key === "Enter" && add()} placeholder="Type a new issue…" aria-label="New issue" className={box} /></td>
      <td className="px-2 py-1.5">{team ? <Input value={f.ownerRemarks} onChange={(e) => setF({ ...f, ownerRemarks: e.target.value })} placeholder="Remarks" aria-label="Owner remarks" className={box} /> : <p className="px-2 py-1.5 text-ink-3">—</p>}</td>
      <td className="px-2 py-1.5">{team ? <Input type="date" value={f.dueDate} onChange={(e) => setF({ ...f, dueDate: e.target.value })} aria-label="End date" className={box} /> : <p className="px-2 py-1.5 text-ink-3">—</p>}</td>
      <td className="px-2 py-1.5"><Input value={f.teamRemarks} onChange={(e) => setF({ ...f, teamRemarks: e.target.value })} placeholder="Remarks" aria-label="Team remarks" className={box} /></td>
      <td className="px-2 py-1.5"><StatusSelect value={f.statusId} statuses={board.statuses} final={board.can.final || team} can onChange={(v) => setF({ ...f, statusId: v })} /></td>
      <td className="px-2 py-1.5">
        {team ? <Select value={f.assignee} onChange={(e) => setF({ ...f, assignee: e.target.value })} aria-label="Assign to" className={box}>
          <option value="">Not assigned</option>{board.people.map((p) => <option key={p.ref} value={p.ref}>{p.name}</option>)}
        </Select> : <p className="px-2 py-1.5 text-ink-3">—</p>}
      </td>
      <td className="px-2 py-1.5 text-right"><Button size="sm" variant="primary" disabled={!f.title.trim() || busy} onClick={add}>Add</Button></td>
    </tr>
  );
}

// ------------------------------------------------------------------ history & comments
type Ev = { id: string; byName: string; kind: string; body: string; createdAt: string };
function IssueDrawer({ pkey, issue, id, onClose, onChanged }: { pkey: string; issue: Issue | null; id: string; onClose: () => void; onChanged: () => void }) {
  const toast = useToast();
  const [list, setList] = useState<Ev[] | null>(null);
  const [text, setText] = useState("");
  const call = useCallback((action: string, data: Record<string, unknown> = {}) =>
    api<{ events?: Ev[] }>(`/api/issues/board?p=${encodeURIComponent(pkey)}`, { method: "POST", json: { action, id, data } }), [pkey, id]);
  const load = useCallback(() => call("events").then((r) => setList(r.events ?? [])).catch((e) => toast(e.message, "error")), [call, toast]);
  useEffect(() => { load(); }, [load]);
  const send = async () => {
    if (!text.trim()) return;
    try { await call("comment", { body: text }); setText(""); load(); onChanged(); } catch (e) { toast((e as Error).message, "error"); }
  };
  return (
    <Modal open onClose={onClose} title={issue ? `#${issue.n} · ${issue.title.slice(0, 60)}${issue.title.length > 60 ? "…" : ""}` : "Issue"} width={560}>
      <form onSubmit={(e) => { e.preventDefault(); send(); }} className="mb-4 rounded-xl border border-line p-2 focus-within:border-brand focus-within:ring-3 focus-within:ring-brand/15">
        <textarea value={text} onChange={(e) => setText(e.target.value)} rows={3} aria-label="Comment" placeholder="Add a comment: what you found, what you changed, what's left…"
          onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); send(); } }} className="w-full resize-y bg-transparent px-1.5 py-1 text-[14px] outline-none" />
        <div className="flex justify-end px-1"><Button size="sm" variant="primary" disabled={!text.trim()}>Comment</Button></div>
      </form>
      {list === null ? <p className="py-6 text-center text-sm text-ink-3">Loading…</p> : (
        <ol className="flex flex-col gap-2.5">
          {list.map((e) => (
            <li key={e.id} className={cx("rounded-xl px-3.5 py-2.5", e.kind === "comment" ? "border border-line bg-surface" : "bg-surface-2/70")}>
              <p className="text-[12.5px] text-ink-2"><strong className="font-semibold text-ink">{e.byName}</strong> · {when(e.createdAt)}</p>
              <p className={cx("mt-0.5 whitespace-pre-wrap", e.kind === "comment" ? "text-[14.5px]" : "text-[13.5px] text-ink-2")}>{e.body}</p>
            </li>
          ))}
        </ol>
      )}
    </Modal>
  );
}

// ------------------------------------------------------------------ sharing
type ShareRow = { id: string; email: string; name: string | null; app: string; status: string; createdAt: string; invitedByName: string };
function ShareModal({ projectId, name, onClose }: { projectId: string; name: string; onClose: () => void }) {
  const toast = useToast();
  const [rows, setRows] = useState<ShareRow[] | null>(null);
  const [taskboard, setTaskboard] = useState(false);
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => { api<{ shares: ShareRow[]; taskboard: boolean }>(`/api/issues/shares?project=${projectId}`).then((r) => { setRows(r.shares); setTaskboard(r.taskboard); }).catch((e) => setError(e.message)); }, [projectId]);
  const share = async () => {
    setBusy(true); setError("");
    try {
      const r = await api<{ shares: ShareRow[]; share: ShareRow }>(`/api/issues/shares?project=${projectId}`, { method: "POST", json: { email } });
      setRows(r.shares); setEmail(""); toast(`Request sent to ${r.share.name ?? r.share.email}`);
    } catch (e) { setError((e as Error).message); }
    setBusy(false);
  };
  const stop = async (s: ShareRow) => {
    if (!confirm(`Stop sharing ${name} with ${s.name ?? s.email}? They lose access straight away.`)) return;
    try { setRows((await api<{ shares: ShareRow[] }>(`/api/issues/shares?project=${projectId}&share=${s.id}`, { method: "DELETE" })).shares); }
    catch (e) { toast((e as Error).message, "error"); }
  };
  const label: Record<string, string> = { pending: "Waiting to accept", accepted: "Has access", declined: "Declined" };
  return (
    <Modal open onClose={onClose} title={`Share ${name}`} width={540}>
      <p className="mb-3 text-sm text-ink-2">
        Enter the email they use to sign in to Zentra{taskboard ? " or Taskboard" : ""}. They get a request, and once they accept they see this project&apos;s issues (and nothing else of yours) on their own Issues page.
      </p>
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (email.trim()) share(); }}>
        <Input autoFocus type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@company.com" aria-label="Email" className="flex-1" />
        <Button variant="primary" icon={<Share2 size={15} />} disabled={busy || !email.trim()}>Share</Button>
      </form>
      {error && <p className="mt-2 text-sm text-danger">{error}</p>}
      {rows && rows.length > 0 && (
        <ul className="mt-4 divide-y divide-line rounded-xl border border-line">
          {rows.map((s) => (
            <li key={s.id} className="flex items-center gap-3 px-3 py-2.5 text-sm">
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{s.name ?? s.email} <span className="ml-1 rounded-full bg-surface-2 px-1.5 py-0.5 text-[11px] font-medium text-ink-2">{s.app === "taskboard" ? "Taskboard" : "Zentra"}</span></p>
                <p className="truncate text-[12.5px] text-ink-3">{s.name ? `${s.email} · ` : ""}{label[s.status]} · shared by {s.invitedByName}</p>
              </div>
              <Button size="sm" variant="ghost" onClick={() => stop(s)}>{s.status === "declined" ? "Remove" : "Stop sharing"}</Button>
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
}

// ------------------------------------------------------------------ statuses
function StatusesModal({ list, onClose, onSaved }: { list: Status[]; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [rows, setRows] = useState<(Omit<Status, "id"> & { id: string | null; k: string })[]>(list.map((s) => ({ ...s, k: s.id })));
  const [busy, setBusy] = useState(false);
  const upd = (k: string, p: Partial<Status>) => setRows((r) => r.map((x) => (x.k === k ? { ...x, ...p } : x)));
  const move = (i: number, d: number) => setRows((r) => { const n = [...r]; const [x] = n.splice(i, 1); n.splice(i + d, 0, x); return n; });
  const save = async () => {
    setBusy(true);
    try { await api("/api/issues/statuses", { method: "PUT", json: { statuses: rows } }); toast("Statuses saved"); onSaved(); }
    catch (e) { toast((e as Error).message, "error"); }
    setBusy(false);
  };
  return (
    <Modal open onClose={onClose} title="Issue statuses" width={620}
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" disabled={busy} onClick={save}>Save statuses</Button></>}>
      <p className="mb-3 text-sm text-ink-2">The status list for every project in this company, in order. <strong className="text-ink">Completed</strong> statuses count as done. <strong className="text-ink">Owner only</strong> statuses can be set only by the project&apos;s owner or whoever raised the issue, never by someone the project is shared with.</p>
      <ul className="flex flex-col gap-1.5">
        {rows.map((s, i) => (
          <li key={s.k} className="flex flex-wrap items-center gap-2 rounded-xl border border-line px-2.5 py-2">
            <div className="flex flex-col">
              <button type="button" disabled={i === 0} onClick={() => move(i, -1)} className="text-ink-3 hover:text-ink disabled:opacity-30" aria-label={`Move ${s.name} up`}><ArrowUp size={13} /></button>
              <button type="button" disabled={i === rows.length - 1} onClick={() => move(i, 1)} className="text-ink-3 hover:text-ink disabled:opacity-30" aria-label={`Move ${s.name} down`}><ArrowDown size={13} /></button>
            </div>
            <input type="color" value={s.color} onChange={(e) => upd(s.k, { color: e.target.value })} aria-label={`Colour of ${s.name}`} className="size-8 cursor-pointer rounded border border-line bg-transparent p-0.5" />
            <Input value={s.name} onChange={(e) => upd(s.k, { name: e.target.value })} aria-label="Status name" className="!h-9 min-w-40 flex-1" />
            <label className="flex items-center gap-1.5 text-[13px]"><input type="checkbox" checked={s.done} onChange={(e) => upd(s.k, { done: e.target.checked })} className="size-4 accent-[var(--brand)]" />Completed</label>
            <label className="flex items-center gap-1.5 text-[13px]"><input type="checkbox" checked={s.ownerOnly} onChange={(e) => upd(s.k, { ownerOnly: e.target.checked })} className="size-4 accent-[var(--brand)]" />Owner only</label>
            <button type="button" onClick={() => setRows((r) => r.filter((x) => x.k !== s.k))} disabled={rows.length === 1} className="grid size-8 place-items-center rounded-lg text-ink-3 hover:bg-surface-2 hover:text-danger disabled:opacity-30" aria-label={`Remove ${s.name}`}><X size={15} /></button>
          </li>
        ))}
      </ul>
      <Button className="mt-2" variant="ghost" icon={<Plus size={15} />} onClick={() => setRows((r) => [...r, { id: null, k: `new-${Date.now()}`, name: "", color: "#64748B", done: false, ownerOnly: false }])}>Add a status</Button>
      <p className="mt-2 text-[12.5px] text-ink-3">Issues on a status you remove move to the first open status.</p>
    </Modal>
  );
}
