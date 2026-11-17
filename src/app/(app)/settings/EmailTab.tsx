"use client";
import { useMemo, useRef, useState } from "react";
import { Plus, Send, Trash2 } from "lucide-react";
import { Button, Input, Label, Select, StagePill, Toggle, api, cx, useToast } from "@/components/ui";
import { STAGE_KEYS, TEMPLATE_VARS } from "@/lib/constants";
import type { PublicSettings } from "@/lib/settings";
import { Panel } from "./SettingsView";

export type Template = { id: string; name: string; triggerStage: string | null; subject: string; body: string; enabled: boolean };

const SAMPLE: Record<string, string> = {
  first_name: "Priya", full_name: "Priya Sharma", email: "priya@example.com", phone: "+61 412 345 678",
  course: "CPP20218 Cert II in Security Operations", owner_name: "Hannah Brooks",
};

export function EmailTab({ settings, templates, onSaved, onTemplates }: {
  settings: PublicSettings; templates: Template[]; onSaved: (s: PublicSettings) => void; onTemplates: () => void;
}) {
  const toast = useToast();
  const [smtp, setSmtp] = useState({
    emailEnabled: settings.emailEnabled, smtpHost: settings.smtpHost ?? "", smtpPort: String(settings.smtpPort ?? 587),
    smtpSecure: settings.smtpSecure, smtpUser: settings.smtpUser ?? "", smtpPass: settings.smtpPass ?? "",
    emailFromName: settings.emailFromName ?? settings.companyName, emailFrom: settings.emailFrom ?? "", emailReplyTo: settings.emailReplyTo ?? "",
  });
  const [testTo, setTestTo] = useState("");
  const [selId, setSelId] = useState<string | "new">(templates[0]?.id ?? "new");
  const sel = templates.find((t) => t.id === selId);
  const [draft, setDraft] = useState<Template>(sel ?? { id: "", name: "", triggerStage: "", subject: "", body: "", enabled: true });
  const bodyRef = useRef<HTMLTextAreaElement>(null);

  const pick = (t?: Template) => {
    setSelId(t?.id ?? "new");
    setDraft(t ?? { id: "", name: "New template", triggerStage: "", subject: "", body: "Hi {{first_name}},\n\n", enabled: true });
  };

  const saveSmtp = async () => {
    try { onSaved(await api<PublicSettings>("/api/settings", { method: "PATCH", json: smtp })); toast("Email settings saved"); }
    catch (e) { toast((e as Error).message, "error"); }
  };
  const sendTest = async () => {
    try { await api("/api/email/test", { method: "POST", json: { to: testTo } }); toast(`Test email sent to ${testTo}`); }
    catch (e) { toast((e as Error).message, "error"); }
  };
  const saveTemplate = async () => {
    try {
      const t = await api<Template>("/api/templates", { method: "POST", json: { ...draft, id: draft.id || undefined } });
      setSelId(t.id); setDraft(t); onTemplates(); toast("Template saved");
    } catch (e) { toast((e as Error).message, "error"); }
  };
  const deleteTemplate = async () => {
    if (!draft.id || !confirm(`Delete “${draft.name}”?`)) return;
    await api(`/api/templates?id=${draft.id}`, { method: "DELETE" });
    onTemplates(); pick(templates.find((t) => t.id !== draft.id)); toast("Template deleted");
  };
  const insertVar = (v: string) => {
    const el = bodyRef.current; const token = `{{${v}}}`;
    if (!el) return;
    const s = el.selectionStart, e = el.selectionEnd;
    setDraft((d) => ({ ...d, body: d.body.slice(0, s) + token + d.body.slice(e) }));
    setTimeout(() => { el.focus(); el.setSelectionRange(s + token.length, s + token.length); }, 0);
  };

  const render = (t: string) => t.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, k) => (k === "company_name" ? settings.companyName : SAMPLE[k] ?? ""));
  const preview = useMemo(() => ({ subject: render(draft.subject), body: render(draft.body) }), [draft]); // eslint-disable-line

  return (
    <div className="flex flex-col gap-5">
      <Panel
        title="Stage emails"
        sub="Each template goes out automatically when a lead moves into its stage. Leads who opted out, or have no email, are skipped."
        actions={<Button icon={<Plus size={15} />} onClick={() => pick()}>New template</Button>}
      >
        <div className="grid gap-5 xl:grid-cols-[220px_1fr]">
          <ul className="flex flex-col gap-1">
            {templates.map((t) => (
              <li key={t.id}>
                <button onClick={() => pick(t)} className={cx("w-full rounded-xl border px-3 py-2.5 text-left", selId === t.id ? "border-brand bg-brand-softer" : "border-line hover:bg-surface-2")}>
                  <span className="block truncate text-sm font-medium">{t.name}</span>
                  <span className="mt-1 flex items-center gap-1.5 text-xs text-ink-3">
                    {t.triggerStage ? <StagePill stage={t.triggerStage} /> : "Manual only"}
                    {!t.enabled && <span>· Off</span>}
                  </span>
                </button>
              </li>
            ))}
            {selId === "new" && <li className="rounded-xl border border-brand bg-brand-softer px-3 py-2.5 text-sm font-medium">{draft.name || "New template"}</li>}
          </ul>

          <div className="grid gap-5 2xl:grid-cols-2">
            <div className="flex flex-col gap-3">
              <label><Label>Template name</Label><Input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} /></label>
              <div className="grid grid-cols-[1fr_auto] items-end gap-3">
                <label>
                  <Label>Send when a lead moves to</Label>
                  <Select value={draft.triggerStage ?? ""} onChange={(e) => setDraft({ ...draft, triggerStage: e.target.value })}>
                    <option value="">Don't send automatically</option>
                    {STAGE_KEYS.map((s) => <option key={s}>{s}</option>)}
                  </Select>
                </label>
                <label className="flex h-9 items-center gap-2 text-[13px]"><Toggle checked={draft.enabled} onChange={(v) => setDraft({ ...draft, enabled: v })} label="Template on" />On</label>
              </div>
              <label><Label>Subject</Label><Input value={draft.subject} onChange={(e) => setDraft({ ...draft, subject: e.target.value })} /></label>
              <label>
                <Label>Message</Label>
                <textarea ref={bodyRef} rows={12} value={draft.body} onChange={(e) => setDraft({ ...draft, body: e.target.value })}
                  className="w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm leading-relaxed outline-none focus:border-brand focus:ring-3 focus:ring-brand/15" />
              </label>
              <div className="flex flex-wrap gap-1.5">
                <span className="text-xs text-ink-3">Insert:</span>
                {TEMPLATE_VARS.map((v) => (
                  <button key={v} onClick={() => insertVar(v)} className="rounded-md bg-surface-2 px-1.5 py-0.5 text-xs text-ink-2 ring-1 ring-line hover:text-ink">{v.replace("_", " ")}</button>
                ))}
              </div>
              <div className="flex gap-2 pt-1">
                <Button variant="primary" onClick={saveTemplate}>Save template</Button>
                {draft.id && <Button variant="ghost" icon={<Trash2 size={14} />} onClick={deleteTemplate}>Delete</Button>}
              </div>
            </div>
            <div>
              <Label hint="With sample details">Preview</Label>
              <div className="overflow-hidden rounded-xl border border-line bg-canvas">
                <div className="h-1.5 bg-brand" />
                <div className="bg-surface px-5 py-4">
                  <p className="text-xs text-ink-3">Subject</p>
                  <p className="mb-4 text-sm font-semibold">{preview.subject || "—"}</p>
                  <div className="whitespace-pre-line text-sm leading-relaxed text-ink">{preview.body}</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </Panel>

      <Panel
        title="Sending"
        sub="Connect any SMTP mailbox — Microsoft 365, Google Workspace, SendGrid, Amazon SES. Until this is on, stage emails are saved as drafts on the lead."
        actions={<label className="flex items-center gap-2 text-sm font-medium"><Toggle checked={smtp.emailEnabled} onChange={(v) => setSmtp({ ...smtp, emailEnabled: v })} label="Send emails" />{smtp.emailEnabled ? "Sending on" : "Sending off"}</label>}
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <label><Label>SMTP host</Label><Input placeholder="smtp.office365.com" value={smtp.smtpHost} onChange={(e) => setSmtp({ ...smtp, smtpHost: e.target.value })} /></label>
          <div className="grid grid-cols-[1fr_auto] items-end gap-3">
            <label><Label>Port</Label><Input value={smtp.smtpPort} onChange={(e) => setSmtp({ ...smtp, smtpPort: e.target.value })} /></label>
            <label className="flex h-9 items-center gap-2 text-[13px]"><Toggle checked={smtp.smtpSecure} onChange={(v) => setSmtp({ ...smtp, smtpSecure: v })} label="Use SSL" />SSL (port 465)</label>
          </div>
          <label><Label>Username</Label><Input value={smtp.smtpUser} onChange={(e) => setSmtp({ ...smtp, smtpUser: e.target.value })} autoComplete="off" /></label>
          <label><Label>Password or app password</Label><Input type="password" value={smtp.smtpPass} onChange={(e) => setSmtp({ ...smtp, smtpPass: e.target.value })} autoComplete="new-password" /></label>
          <label><Label>From name</Label><Input value={smtp.emailFromName} onChange={(e) => setSmtp({ ...smtp, emailFromName: e.target.value })} /></label>
          <label><Label>From address</Label><Input type="email" placeholder="admissions@yourcollege.com.au" value={smtp.emailFrom} onChange={(e) => setSmtp({ ...smtp, emailFrom: e.target.value })} /></label>
          <label className="sm:col-span-2"><Label hint="Optional">Reply-to</Label><Input type="email" value={smtp.emailReplyTo} onChange={(e) => setSmtp({ ...smtp, emailReplyTo: e.target.value })} /></label>
        </div>
        <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-line pt-4">
          <Button variant="primary" onClick={saveSmtp}>Save sending settings</Button>
          <span className="mx-2 hidden h-5 w-px bg-line sm:block" />
          <Input type="email" placeholder="you@company.com" value={testTo} onChange={(e) => setTestTo(e.target.value)} className="w-56" />
          <Button icon={<Send size={14} />} onClick={sendTest} disabled={!testTo}>Send test</Button>
        </div>
      </Panel>
    </div>
  );
}
