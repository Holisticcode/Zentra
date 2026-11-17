"use client";
import { useState } from "react";
import { Copy, FlaskConical, RefreshCw } from "lucide-react";
import { Button, Input, Label, SourceMark, StagePill, Toggle, api, notifyChanged, useToast } from "@/components/ui";
import { useContactPanel } from "@/components/workspace";
import { STAGE_KEYS } from "@/lib/constants";
import type { PublicSettings } from "@/lib/settings";
import type { SyncRules } from "@/db/schema";
import { Panel } from "./SettingsView";

const randomToken = () => Array.from(crypto.getRandomValues(new Uint8Array(18)), (b) => b.toString(16).padStart(2, "0")).join("");

export function IntegrationsTab({ settings, hooks, onSaved }: { settings: PublicSettings; hooks: { meta: string; google: string }; onSaved: (s: PublicSettings) => void }) {
  const toast = useToast();
  const panel = useContactPanel();
  const [f, setF] = useState({
    metaEnabled: settings.metaEnabled, metaVerifyToken: settings.metaVerifyToken ?? "", metaAppSecret: settings.metaAppSecret ?? "",
    metaPageAccessToken: settings.metaPageAccessToken ?? "", metaDatasetId: settings.metaDatasetId ?? "", metaCapiToken: settings.metaCapiToken ?? "",
    metaApiVersion: settings.metaApiVersion, metaTestEventCode: settings.metaTestEventCode ?? "",
    googleEnabled: settings.googleEnabled, googleWebhookKey: settings.googleWebhookKey ?? "", googleDeveloperToken: settings.googleDeveloperToken ?? "",
    googleClientId: settings.googleClientId ?? "", googleClientSecret: settings.googleClientSecret ?? "", googleRefreshToken: settings.googleRefreshToken ?? "",
    googleCustomerId: settings.googleCustomerId ?? "", googleLoginCustomerId: settings.googleLoginCustomerId ?? "", googleApiVersion: settings.googleApiVersion,
  });
  const [rules, setRules] = useState<SyncRules>((settings.syncRules ?? {}) as SyncRules);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }));

  const save = async (extra?: Record<string, unknown>) => {
    try { onSaved(await api<PublicSettings>("/api/settings", { method: "PATCH", json: { ...f, syncRules: rules, ...extra } })); toast("Integrations saved"); }
    catch (e) { toast((e as Error).message, "error"); }
  };
  const copy = (v: string) => { navigator.clipboard.writeText(v); toast("Copied"); };
  const testLead = async (platform: "meta" | "google") => {
    const r = await api<{ id: string }>("/api/webhooks/test", { method: "POST", json: { platform } });
    notifyChanged(); toast("Test lead created"); panel.open(r.id);
  };
  const setRule = (stage: string, k: "meta" | "google", v: string) => setRules((r) => ({ ...r, [stage]: { ...r[stage], [k]: v } }));

  const metaUrl = hooks.meta;
  const googleUrl = hooks.google;

  return (
    <div className="flex flex-col gap-5">
      {/* META */}
      <Panel
        title="Meta lead ads"
        sub="Facebook and Instagram lead forms arrive here within seconds, and enrolment results go back through the Conversions API."
        actions={<div className="flex items-center gap-3"><SourceMark source="Meta" size={22} /><Toggle checked={f.metaEnabled} onChange={(v) => setF({ ...f, metaEnabled: v })} label="Meta on" /></div>}
      >
        <Steps>
          <Step n={1} title="Receive leads">
            In your Meta app, subscribe the Page to the <b>leadgen</b> webhook with this callback URL and verify token.
            <CopyRow label="Callback URL" value={metaUrl} onCopy={copy} />
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <label>
                <Label hint={<button className="text-brand-ink hover:underline" onClick={() => setF({ ...f, metaVerifyToken: randomToken() })}>Generate</button>}>Verify token</Label>
                <Input value={f.metaVerifyToken} onChange={set("metaVerifyToken")} />
              </label>
              <label><Label hint="Checks the webhook is really from Meta">App secret</Label><Input type="password" value={f.metaAppSecret} onChange={set("metaAppSecret")} autoComplete="off" /></label>
              <label className="sm:col-span-2"><Label hint="Needs leads_retrieval permission">Page access token</Label><Input type="password" value={f.metaPageAccessToken} onChange={set("metaPageAccessToken")} autoComplete="off" /></label>
            </div>
          </Step>
          <Step n={2} title="Send results back">
            Create a CRM dataset in Events Manager and generate a Conversions API token for it.
            <div className="mt-3 grid gap-3 sm:grid-cols-3">
              <label><Label>Dataset (pixel) ID</Label><Input value={f.metaDatasetId} onChange={set("metaDatasetId")} /></label>
              <label><Label>Conversions API token</Label><Input type="password" value={f.metaCapiToken} onChange={set("metaCapiToken")} autoComplete="off" /></label>
              <label><Label hint="Optional">Test event code</Label><Input value={f.metaTestEventCode} onChange={set("metaTestEventCode")} placeholder="TEST1234" /></label>
            </div>
          </Step>
        </Steps>
        <div className="mt-5 flex flex-wrap gap-2 border-t border-line pt-4">
          <Button variant="primary" onClick={() => save()}>Save Meta settings</Button>
          <Button icon={<FlaskConical size={14} />} onClick={() => testLead("meta")}>Create a test Meta lead</Button>
        </div>
      </Panel>

      {/* GOOGLE */}
      <Panel
        title="Google Ads lead forms"
        sub="Lead form extensions post straight here. Enrolments are uploaded as offline conversions using the click ID or a hashed email."
        actions={<div className="flex items-center gap-3"><SourceMark source="Google" size={22} /><Toggle checked={f.googleEnabled} onChange={(v) => setF({ ...f, googleEnabled: v })} label="Google on" /></div>}
      >
        <Steps>
          <Step n={1} title="Receive leads">
            In each lead form, under <b>Lead delivery → Webhook integration</b>, paste this URL and key, then press “Send test data”.
            <CopyRow label="Webhook URL" value={googleUrl} onCopy={copy} />
            <label className="mt-3 block sm:w-1/2">
              <Label hint={<button className="text-brand-ink hover:underline" onClick={() => setF({ ...f, googleWebhookKey: randomToken() })}>Generate</button>}>Key</Label>
              <Input value={f.googleWebhookKey} onChange={set("googleWebhookKey")} />
            </label>
          </Step>
          <Step n={2} title="Send results back">
            Uses the Google Ads API. You need a developer token and an OAuth client with a refresh token for a user who can access the account.
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <label><Label hint="123-456-7890">Customer ID</Label><Input value={f.googleCustomerId} onChange={set("googleCustomerId")} /></label>
              <label><Label hint="Only if you sign in through a manager account">Manager (MCC) ID</Label><Input value={f.googleLoginCustomerId} onChange={set("googleLoginCustomerId")} /></label>
              <label><Label>Developer token</Label><Input type="password" value={f.googleDeveloperToken} onChange={set("googleDeveloperToken")} autoComplete="off" /></label>
              <label><Label>OAuth client ID</Label><Input value={f.googleClientId} onChange={set("googleClientId")} /></label>
              <label><Label>OAuth client secret</Label><Input type="password" value={f.googleClientSecret} onChange={set("googleClientSecret")} autoComplete="off" /></label>
              <label><Label>Refresh token</Label><Input type="password" value={f.googleRefreshToken} onChange={set("googleRefreshToken")} autoComplete="off" /></label>
              <label><Label hint="Change only when Google retires a version">API version</Label><Input value={f.googleApiVersion} onChange={set("googleApiVersion")} /></label>
            </div>
          </Step>
        </Steps>
        <div className="mt-5 flex flex-wrap gap-2 border-t border-line pt-4">
          <Button variant="primary" onClick={() => save()}>Save Google settings</Button>
          <Button icon={<FlaskConical size={14} />} onClick={() => testLead("google")}>Create a test Google lead</Button>
        </div>
      </Panel>

      {/* RULES */}
      <Panel
        title="What gets reported back"
        sub="When a lead reaches one of these stages, the event is sent to the platform the lead came from. Leave a box empty to skip it."
        actions={<Button variant="primary" icon={<RefreshCw size={14} />} onClick={() => save()}>Save rules</Button>}
      >
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-sm">
            <thead>
              <tr className="text-left text-xs text-ink-3">
                <th className="pb-2 font-medium">Stage</th>
                <th className="pb-2 font-medium"><span className="inline-flex items-center gap-1.5"><SourceMark source="Meta" size={14} />Meta event name</span></th>
                <th className="pb-2 font-medium"><span className="inline-flex items-center gap-1.5"><SourceMark source="Google" size={14} />Google conversion action ID</span></th>
              </tr>
            </thead>
            <tbody>
              {STAGE_KEYS.filter((s) => s !== "New").map((s) => (
                <tr key={s} className="border-t border-line">
                  <td className="py-2 pr-3"><StagePill stage={s} /></td>
                  <td className="py-2 pr-3"><Input value={rules[s]?.meta ?? ""} onChange={(e) => setRule(s, "meta", e.target.value)} placeholder="e.g. Enrolled" /></td>
                  <td className="py-2"><Input value={rules[s]?.google ?? ""} onChange={(e) => setRule(s, "google", e.target.value.replace(/\D/g, ""))} placeholder="e.g. 987654321" inputMode="numeric" /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-xs text-ink-3">
          Meta: use the same stage names you set in your CRM dataset so “Conversion leads” optimisation can learn from them.
          Google: create an “Import → CRM / clicks” conversion action and paste its numeric ID.
        </p>
      </Panel>
    </div>
  );
}

function Steps({ children }: { children: React.ReactNode }) {
  return <ol className="flex flex-col gap-5">{children}</ol>;
}
function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <li className="grid grid-cols-[28px_1fr] gap-3">
      <span className="flex size-7 items-center justify-center rounded-full bg-brand-soft text-[13px] font-semibold text-brand-ink">{n}</span>
      <div className="text-[13.5px] text-ink-2">
        <p className="mb-1 text-sm font-semibold text-ink">{title}</p>
        {children}
      </div>
    </li>
  );
}
function CopyRow({ label, value, onCopy }: { label: string; value: string; onCopy: (v: string) => void }) {
  return (
    <div className="mt-3 flex items-center gap-2 rounded-lg border border-line bg-surface-2 py-1 pl-3 pr-1">
      <span className="text-xs text-ink-3">{label}</span>
      <code className="min-w-0 flex-1 truncate text-[13px] text-ink">{value}</code>
      <Button size="sm" variant="ghost" icon={<Copy size={13} />} onClick={() => onCopy(value)}>Copy</Button>
    </div>
  );
}
