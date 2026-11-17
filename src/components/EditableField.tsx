"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Check, Pencil } from "lucide-react";
import { cx } from "./ui";
import { toDateInput } from "@/lib/format";

type Kind = "text" | "email" | "tel" | "number" | "date" | "select" | "textarea";

export function EditableField({
  label, value, display, kind = "text", options, placeholder = "—", onSave, mono,
}: {
  label: string;
  value: string | number | null | undefined;
  display?: ReactNode;
  kind?: Kind;
  options?: { value: string; label: string }[] | string[];
  placeholder?: string;
  onSave: (v: string) => Promise<unknown>;
  mono?: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [saving, setSaving] = useState(false);
  const ref = useRef<HTMLInputElement & HTMLSelectElement & HTMLTextAreaElement>(null);

  const initial = kind === "date" ? toDateInput(value as string) : value === null || value === undefined ? "" : String(value);
  useEffect(() => { if (editing) { setDraft(initial); setTimeout(() => ref.current?.focus(), 0); } }, [editing]); // eslint-disable-line

  const commit = async (v = draft) => {
    if (v === initial) { setEditing(false); return; }
    setSaving(true);
    try { await onSave(v); setEditing(false); } finally { setSaving(false); }
  };

  const opts = (options ?? []).map((o) => (typeof o === "string" ? { value: o, label: o } : o));
  const base = "w-full rounded-md border border-brand bg-surface px-2 py-1 text-[13.5px] outline-none ring-3 ring-brand/15";

  return (
    <div className="group grid grid-cols-[132px_1fr] items-start gap-3 rounded-lg px-2 py-1.5 hover:bg-surface-2">
      <span className="pt-0.5 text-[13px] text-ink-2">{label}</span>
      {editing ? (
        <div className="flex items-start gap-1.5">
          {kind === "select" ? (
            <select ref={ref} className={base} value={draft} disabled={saving} onChange={(e) => { setDraft(e.target.value); commit(e.target.value); }} onBlur={() => setEditing(false)} onKeyDown={(e) => e.key === "Escape" && setEditing(false)}>
              <option value="">— None —</option>
              {opts.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          ) : kind === "textarea" ? (
            <textarea ref={ref} rows={4} className={base} value={draft} disabled={saving} onChange={(e) => setDraft(e.target.value)} onBlur={() => commit()} onKeyDown={(e) => { if (e.key === "Escape") setEditing(false); if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) commit(); }} />
          ) : (
            <input ref={ref} type={kind} className={base} value={draft} disabled={saving} onChange={(e) => setDraft(e.target.value)} onBlur={() => commit()} onKeyDown={(e) => { if (e.key === "Enter") commit(); if (e.key === "Escape") setEditing(false); }} />
          )}
          {kind !== "select" && (
            <button onMouseDown={(e) => { e.preventDefault(); commit(); }} aria-label="Save" className="mt-0.5 inline-flex size-6 shrink-0 items-center justify-center rounded-md bg-brand text-white">
              <Check size={13} />
            </button>
          )}
        </div>
      ) : (
        <button onClick={() => setEditing(true)} className="flex min-w-0 items-start justify-between gap-2 text-left">
          <span className={cx("min-w-0 break-words text-[13.5px]", initial ? "text-ink" : "text-ink-3", mono && "tnum")}>
            {initial ? display ?? initial : placeholder}
          </span>
          <Pencil size={13} className="mt-1 shrink-0 text-ink-3 opacity-0 group-hover:opacity-100" />
        </button>
      )}
    </div>
  );
}
