"use client";
import { useRef, useState } from "react";
import { ImagePlus, Trash2 } from "lucide-react";
import { Button, Input, Label, Select, api, cx, useToast } from "@/components/ui";
import { BRAND_PRESETS } from "@/lib/constants";
import type { PublicSettings } from "@/lib/settings";
import { Panel } from "./SettingsView";
import { ZentraMark } from "@/components/ZentraMark";

const ZONES = ["Australia/Melbourne", "Australia/Sydney", "Australia/Brisbane", "Australia/Adelaide", "Australia/Perth", "Pacific/Auckland", "Asia/Kolkata", "Asia/Singapore", "Asia/Dubai", "Europe/London", "America/New_York", "America/Los_Angeles"];

/** Shrinks the uploaded logo so it stays light in the database. */
async function toSmallDataUrl(file: File) {
  if (file.type === "image/svg+xml") return await new Promise<string>((r) => { const fr = new FileReader(); fr.onload = () => r(fr.result as string); fr.readAsDataURL(file); });
  const img = await createImageBitmap(file);
  const scale = Math.min(1, 256 / Math.max(img.width, img.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(img.width * scale); canvas.height = Math.round(img.height * scale);
  canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/png");
}

export function WorkspaceTab({ settings, onSaved }: { settings: PublicSettings; onSaved: (s: PublicSettings) => void }) {
  const [f, setF] = useState({
    companyName: settings.companyName, logoDataUrl: settings.logoDataUrl ?? "", brandColor: settings.brandColor,
    timezone: settings.timezone, locale: settings.locale, dialCode: settings.dialCode, currency: settings.currency,
  });
  const [saving, setSaving] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const toast = useToast();

  const setBrand = (c: string) => { setF((x) => ({ ...x, brandColor: c })); document.documentElement.style.setProperty("--brand", c); };

  const save = async () => {
    setSaving(true);
    try {
      const s = await api<PublicSettings>("/api/settings", { method: "PATCH", json: f });
      onSaved(s); toast("Workspace saved");
    } catch (e) { toast((e as Error).message, "error"); }
    finally { setSaving(false); }
  };

  return (
    <div className="flex flex-col gap-5">
      <Panel title="Brand" sub="Shown in the sidebar, emails and browser tab." actions={<Button variant="primary" onClick={save} disabled={saving}>{saving ? "Saving…" : "Save changes"}</Button>}>
        <div className="grid gap-6 md:grid-cols-[1fr_280px]">
          <div className="flex flex-col gap-5">
            <label><Label>Company name</Label><Input value={f.companyName} onChange={(e) => setF({ ...f, companyName: e.target.value })} /></label>
            <div>
              <Label hint="PNG, JPG or SVG — square works best. Without one, the Zentra logo is shown.">Logo</Label>
              <div className="flex items-center gap-3">
                <div className="flex size-16 items-center justify-center overflow-hidden rounded-xl border border-dashed border-line-strong bg-surface-2">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {f.logoDataUrl ? <img src={f.logoDataUrl} alt="Logo preview" className="size-full object-contain" /> : <ImagePlus size={20} className="text-ink-3" />}
                </div>
                <Button onClick={() => file.current?.click()}>Upload logo</Button>
                {f.logoDataUrl && <Button variant="ghost" icon={<Trash2 size={14} />} onClick={() => setF({ ...f, logoDataUrl: "" })}>Remove</Button>}
                <input ref={file} type="file" accept="image/png,image/jpeg,image/svg+xml,image/webp" hidden
                  onChange={async (e) => { const fl = e.target.files?.[0]; if (fl) setF({ ...f, logoDataUrl: await toSmallDataUrl(fl) }); e.target.value = ""; }} />
              </div>
            </div>
            <div>
              <Label>Brand colour</Label>
              <div className="flex flex-wrap items-center gap-2">
                {BRAND_PRESETS.map((p) => (
                  <button key={p.value} onClick={() => setBrand(p.value)} title={p.name}
                    className={cx("flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-[13px]", f.brandColor.toLowerCase() === p.value.toLowerCase() ? "border-ink" : "border-line hover:border-line-strong")}>
                    <span className="size-4 rounded-full" style={{ background: p.value }} />{p.name}
                  </button>
                ))}
                <label className="flex items-center gap-2 rounded-lg border border-line px-2 py-1 text-[13px]">
                  <input type="color" value={f.brandColor} onChange={(e) => setBrand(e.target.value)} className="size-6 cursor-pointer rounded border-0 bg-transparent p-0" aria-label="Custom colour" />
                  <span className="tnum uppercase">{f.brandColor}</span>
                </label>
              </div>
            </div>
          </div>
          {/* Live preview */}
          <div className="rounded-xl border border-line bg-canvas p-3" aria-label="Preview">
            <p className="mb-2 text-xs text-ink-3">Preview</p>
            <div className="rounded-lg border border-line bg-surface p-3">
              <div className="mb-3 flex items-center gap-2">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {f.logoDataUrl ? <img src={f.logoDataUrl} alt="" className="size-7 rounded-md object-contain" /> : <ZentraMark size={28} />}
                <span className="truncate text-[13px] font-semibold">{f.companyName || "Your company"}</span>
              </div>
              <div className="mb-1 rounded-md px-2 py-1.5 text-[13px] font-semibold" style={{ background: `color-mix(in oklab, ${f.brandColor} 12%, var(--surface))`, color: `color-mix(in oklab, ${f.brandColor} 78%, var(--ink))` }}>Dashboard</div>
              <div className="px-2 py-1.5 text-[13px] text-ink-2">Pipeline</div>
              <div className="px-2 py-1.5 text-[13px] text-ink-2">Contacts</div>
              <div className="mt-3 rounded-md px-3 py-2 text-center text-[13px] font-medium text-white" style={{ background: f.brandColor }}>Add lead</div>
            </div>
          </div>
        </div>
      </Panel>

      <Panel title="Region" sub="Used for “today”, follow-up dates and matching phone numbers when reporting back to ad platforms.">
        <div className="grid gap-4 sm:grid-cols-2">
          <label><Label>Time zone</Label><Select value={f.timezone} onChange={(e) => setF({ ...f, timezone: e.target.value })}>{(ZONES.includes(f.timezone) ? ZONES : [f.timezone, ...ZONES]).map((z) => <option key={z}>{z}</option>)}</Select></label>
          <label><Label>Date format</Label><Select value={f.locale} onChange={(e) => setF({ ...f, locale: e.target.value })}><option value="en-AU">Day/month/year (en-AU)</option><option value="en-GB">Day/month/year (en-GB)</option><option value="en-IN">Day/month/year (en-IN)</option><option value="en-US">Month/day/year (en-US)</option></Select></label>
          <label><Label hint="Without +">Default country calling code</Label><Input value={f.dialCode} onChange={(e) => setF({ ...f, dialCode: e.target.value.replace(/\D/g, "") })} /></label>
          <label><Label>Currency</Label><Input value={f.currency} onChange={(e) => setF({ ...f, currency: e.target.value.toUpperCase() })} maxLength={3} /></label>
        </div>
        <p className="mt-3 text-xs text-ink-3">Server-side “today” also follows APP_TIMEZONE in your .env file — keep the two the same.</p>
      </Panel>
    </div>
  );
}
