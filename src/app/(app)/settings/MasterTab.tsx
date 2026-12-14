"use client";
import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Button, Input, Toggle, api, cx, useToast } from "@/components/ui";
import type { MasterItem } from "@/db/schema";
import { Panel } from "./SettingsView";

const KINDS = [
  { kind: "department", label: "Departments", help: "Used on employees, the team dashboard and forecasts." },
  { kind: "designation", label: "Designations", help: "Job titles shown on employee cards." },
  { kind: "shift", label: "Shifts", help: "Working hours. Sign-ins after start + grace minutes are marked late on the team dashboard." },
  { kind: "lead_source", label: "Lead sources", help: "Choices for a lead's enquiry source." },
  { kind: "course", label: "Courses / products", help: "Choices for a lead's course." },
  { kind: "task_type", label: "Task types", help: "Categories for tasks." },
  { kind: "lead_outcome", label: "Lead outcomes", help: "Outcome reasons people pick on a lead, and when marking it enrolled or not interested. Turning one off hides it from the pick list; leads that already have it keep it." },
];
const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
type Shift = { start?: string; end?: string; days?: number[]; grace?: number };

export function MasterTab({ items, onChange }: { items: MasterItem[]; onChange: () => void }) {
  const [kind, setKind] = useState("department");
  const [name, setName] = useState("");
  const toast = useToast();
  const k = KINDS.find((x) => x.kind === kind)!;
  const list = items.filter((i) => i.kind === kind);

  const save = async (b: Partial<MasterItem> & { kind?: string }, msg?: string) => {
    try { await api("/api/config/master", { method: "POST", json: b }); onChange(); if (msg) toast(msg); return true; }
    catch (e) { toast((e as Error).message, "error"); return false; }
  };
  const add = async () => {
    if (!name.trim()) return;
    const data = kind === "shift" ? { start: "09:00", end: "18:00", days: [1, 2, 3, 4, 5], grace: 15 } : {};
    if (await save({ kind, name, data, sort: list.length }, "Added")) setName("");
  };
  const remove = async (i: MasterItem) => {
    if (!confirm(`Delete “${i.name}”? Anyone using it will show it blank.`)) return;
    await api(`/api/config/master?id=${i.id}`, { method: "DELETE" }); onChange();
  };

  return (
    <Panel title="Master data" sub="The lists people pick from across Zentra.">
      <div className="mb-4 flex flex-wrap gap-1.5">
        {KINDS.map((x) => (
          <button key={x.kind} onClick={() => setKind(x.kind)} className={cx("rounded-full px-3 py-1.5 text-[13px]", kind === x.kind ? "bg-ink text-surface" : "bg-surface-2 text-ink-2 hover:text-ink")}>
            {x.label} <span className="opacity-60 tnum">{items.filter((i) => i.kind === x.kind).length}</span>
          </button>
        ))}
      </div>
      <p className="mb-3 text-[13px] text-ink-2">{k.help}</p>
      <ul className="mb-4 divide-y divide-line rounded-xl border border-line">
        {list.map((i) => <Row key={i.id} item={i} onSave={save} onRemove={() => remove(i)} />)}
        {!list.length && <li className="px-4 py-6 text-center text-sm text-ink-2">Nothing in this list yet.</li>}
      </ul>
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); add(); }}>
        <Input placeholder={`New ${k.label.toLowerCase().replace(/s$/, "").replace(/ \/ .*/, "")}`} value={name} onChange={(e) => setName(e.target.value)} className="sm:w-80" />
        <Button variant="primary" icon={<Plus size={15} />} disabled={!name.trim()}>Add</Button>
      </form>
    </Panel>
  );
}

function Row({ item, onSave, onRemove }: { item: MasterItem; onSave: (b: Partial<MasterItem>, msg?: string) => Promise<boolean>; onRemove: () => void }) {
  const [name, setName] = useState(item.name);
  const shift = item.kind === "shift";
  const [d, setD] = useState<Shift>((item.data as Shift) ?? {});
  const dirty = name !== item.name || (shift && JSON.stringify(d) !== JSON.stringify(item.data));
  const toggleDay = (n: number) => setD((x) => ({ ...x, days: (x.days ?? []).includes(n) ? (x.days ?? []).filter((y) => y !== n) : [...(x.days ?? []), n].sort() }));
  return (
    <li className="flex flex-wrap items-center gap-3 px-4 py-2.5">
      <Input aria-label="Name" value={name} onChange={(e) => setName(e.target.value)} className="!h-8 max-w-64 flex-1" />
      {shift && (
        <div className="flex flex-wrap items-center gap-2 text-[13px]">
          <Input aria-label="Starts" type="time" value={d.start ?? ""} onChange={(e) => setD({ ...d, start: e.target.value })} className="!h-8 !w-28" />
          <span className="text-ink-3">to</span>
          <Input aria-label="Ends" type="time" value={d.end ?? ""} onChange={(e) => setD({ ...d, end: e.target.value })} className="!h-8 !w-28" />
          <span className="text-ink-3">grace</span>
          <Input aria-label="Grace minutes" type="number" min={0} value={d.grace ?? 0} onChange={(e) => setD({ ...d, grace: Number(e.target.value) })} className="!h-8 !w-16" />
          <div className="flex gap-0.5">
            {DAYS.map((x, i) => (
              <button type="button" key={x} onClick={() => toggleDay(i + 1)} aria-pressed={(d.days ?? []).includes(i + 1)}
                className={cx("rounded px-1.5 py-1 text-[11px]", (d.days ?? []).includes(i + 1) ? "bg-brand text-white" : "bg-surface-2 text-ink-3")}>{x}</button>
            ))}
          </div>
        </div>
      )}
      <div className="ml-auto flex items-center gap-2">
        {dirty && <Button size="sm" variant="primary" onClick={() => onSave({ id: item.id, name, data: shift ? d : item.data, active: item.active, sort: item.sort }, "Saved")}>Save</Button>}
        <label className="flex items-center gap-1.5 text-xs text-ink-2"><Toggle checked={item.active} onChange={(v) => onSave({ id: item.id, name: item.name, data: item.data, active: v, sort: item.sort })} label={`${item.name} in use`} /> In use</label>
        <Button size="sm" variant="ghost" onClick={onRemove} aria-label={`Delete ${item.name}`}><Trash2 size={14} /></Button>
      </div>
    </li>
  );
}
