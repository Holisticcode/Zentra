"use client";
import { useState } from "react";
import { Button, Input, Label, Modal, Select, api, notifyChanged, useToast } from "./ui";
import { useContactPanel, useWorkspace } from "./workspace";
import { SOURCES, STAGE_KEYS } from "@/lib/constants";

const blank = { fullName: "", phone: "", email: "", course: "", source: "Manual", stage: "New", ownerId: "" };

export function AddLeadModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [f, setF] = useState(blank);
  const [saving, setSaving] = useState(false);
  const toast = useToast();
  const { team } = useWorkspace();
  const panel = useContactPanel();
  const set = (k: keyof typeof blank) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }));

  const save = async () => {
    setSaving(true);
    try {
      const c = await api<{ id: string; _status: string }>("/api/contacts", { method: "POST", json: f });
      toast(c._status === "merged" ? "Already in your list — opened the existing lead" : "Lead added");
      notifyChanged();
      setF(blank);
      onClose();
      panel.open(c.id);
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Add a lead"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button variant="primary" onClick={save} disabled={saving || !f.fullName.trim()}>{saving ? "Adding…" : "Add lead"}</Button>
        </>
      }
    >
      <form className="grid grid-cols-2 gap-3" onSubmit={(e) => { e.preventDefault(); save(); }}>
        <label className="col-span-2"><Label>Full name</Label><Input autoFocus value={f.fullName} onChange={set("fullName")} placeholder="e.g. Priya Sharma" /></label>
        <label><Label>Mobile</Label><Input value={f.phone} onChange={set("phone")} placeholder="+61 4xx xxx xxx" inputMode="tel" /></label>
        <label><Label>Email</Label><Input type="email" value={f.email} onChange={set("email")} placeholder="name@email.com" /></label>
        <label className="col-span-2"><Label>Course of interest</Label><Input value={f.course} onChange={set("course")} placeholder="e.g. CPP20218 Cert II in Security Operations" /></label>
        <label><Label>Source</Label><Select value={f.source} onChange={set("source")}>{SOURCES.map((s) => <option key={s}>{s}</option>)}</Select></label>
        <label><Label>Stage</Label><Select value={f.stage} onChange={set("stage")}>{STAGE_KEYS.map((s) => <option key={s}>{s}</option>)}</Select></label>
        <label className="col-span-2">
          <Label hint="Leave empty to auto-assign">Owner</Label>
          <Select value={f.ownerId} onChange={set("ownerId")}>
            <option value="">Auto-assign (least busy)</option>
            {team.filter((m) => m.active).map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
          </Select>
        </label>
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}
