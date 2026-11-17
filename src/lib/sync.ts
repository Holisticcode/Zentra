import crypto from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { getSettings } from "./settings";
import type { Contact, Settings, SyncEvent, SyncRules } from "@/db/schema";

const sha256 = (v: string) => crypto.createHash("sha256").update(v).digest("hex");

export function normEmail(e?: string | null) {
  return e ? e.trim().toLowerCase() : null;
}
export function normPhone(p: string | null | undefined, dialCode: string) {
  if (!p) return null;
  let d = p.replace(/[^\d+]/g, "");
  if (d.startsWith("+")) return d.slice(1);
  if (d.startsWith("00")) return d.slice(2);
  if (d.startsWith("0")) return dialCode + d.slice(1);
  if (d.length <= 10) return dialCode + d;
  return d;
}

/**
 * Called after a stage change. Looks up the stage in Settings.syncRules and queues
 * a conversion event for the platform the lead came from, then tries to send it.
 */
export async function queueStageSync(contact: Contact, stage: string) {
  const s = await getSettings();
  const rules = (s.syncRules ?? {}) as SyncRules;
  const rule = rules[stage];
  if (!rule) return [];

  const jobs: { platform: "meta" | "google"; eventName: string }[] = [];
  if (rule.meta && (contact.metaLeadId || contact.source === "Meta")) jobs.push({ platform: "meta", eventName: rule.meta });
  if (rule.google && (contact.gclid || contact.googleLeadId || contact.source === "Google"))
    jobs.push({ platform: "google", eventName: rule.google });

  const created: SyncEvent[] = [];
  for (const j of jobs) {
    const [ev] = await db.insert(schema.syncEvents).values({ contactId: contact.id, platform: j.platform, stage, eventName: j.eventName }).returning();
    created.push(await deliverSyncEvent(ev.id));
  }
  return created;
}

export async function deliverSyncEvent(id: string) {
  const ev = await db.query.syncEvents.findFirst({ where: eq(schema.syncEvents.id, id), with: { contact: true } });
  if (!ev) throw new Error("Sync event not found");
  const s = await getSettings();
  let result: { status: string; payload?: unknown; response?: unknown; error?: string };
  try {
    result = ev.platform === "meta" ? await sendMeta(ev.contact, ev.eventName, s) : await sendGoogle(ev.contact, ev.eventName, s);
  } catch (e) {
    result = { status: "failed", error: e instanceof Error ? e.message : String(e) };
  }
  const [updated] = await db.update(schema.syncEvents).set({
    status: result.status,
    attempts: sql`${schema.syncEvents.attempts} + 1`,
    payload: result.payload ?? null,
    response: result.response ?? null,
    error: result.error ?? null,
  }).where(eq(schema.syncEvents.id, id)).returning();
  const platformName = ev.platform === "meta" ? "Meta" : "Google Ads";
  await db.insert(schema.activities).values({
      contactId: ev.contactId,
      type: "sync",
      title:
        result.status === "sent" ? `Pushed “${ev.eventName}” to ${platformName}` :
        result.status === "skipped" ? `${platformName} push waiting for setup` : `${platformName} push failed`,
      detail: result.error ?? null,
  });
  return updated;
}

/** Meta Conversions API — CRM integration (action_source: system_generated). */
async function sendMeta(c: Contact, eventName: string, s: Settings) {
  if (!s.metaEnabled || !s.metaDatasetId || !s.metaCapiToken) {
    return { status: "skipped", error: "Add a Meta dataset ID and Conversions API token in Settings → Integrations." };
  }
  const user_data: Record<string, unknown> = {};
  if (c.metaLeadId && /^\d+$/.test(c.metaLeadId)) user_data.lead_id = Number(c.metaLeadId);
  const em = normEmail(c.email);
  const ph = normPhone(c.phone, s.dialCode);
  if (em) user_data.em = [sha256(em)];
  if (ph) user_data.ph = [sha256(ph)];

  const payload: Record<string, unknown> = {
    data: [
      {
        event_name: eventName,
        event_time: Math.floor(Date.now() / 1000),
        action_source: "system_generated",
        user_data,
        custom_data: { event_source: "crm", lead_event_source: "Zentra", lead_stage: c.stage },
      },
    ],
  };
  if (s.metaTestEventCode) payload.test_event_code = s.metaTestEventCode;

  const url = `https://graph.facebook.com/${s.metaApiVersion}/${s.metaDatasetId}/events?access_token=${encodeURIComponent(s.metaCapiToken)}`;
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
  const response = await res.json().catch(() => ({}));
  if (!res.ok) return { status: "failed", payload, response, error: response?.error?.message ?? `HTTP ${res.status}` };
  return { status: "sent", payload, response };
}

async function googleAccessToken(s: Settings) {
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: s.googleClientId ?? "",
      client_secret: s.googleClientSecret ?? "",
      refresh_token: s.googleRefreshToken ?? "",
      grant_type: "refresh_token",
    }),
  });
  const j = await res.json();
  if (!res.ok) throw new Error(`Google sign-in failed: ${j.error_description ?? j.error ?? res.status}`);
  return j.access_token as string;
}

/**
 * Google Ads offline conversion upload. `conversionActionId` is the numeric ID
 * of the conversion action set up in Google Ads (Goals → Conversions).
 */
async function sendGoogle(c: Contact, conversionActionId: string, s: Settings) {
  if (!s.googleEnabled || !s.googleDeveloperToken || !s.googleRefreshToken || !s.googleCustomerId || !s.googleClientId) {
    return { status: "skipped", error: "Connect Google Ads in Settings → Integrations." };
  }
  const em = normEmail(c.email);
  if (!c.gclid && !em) return { status: "failed", error: "Lead has no GCLID or email to match in Google Ads." };

  const cid = s.googleCustomerId.replace(/-/g, "");
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  const dt = `${now.getUTCFullYear()}-${pad(now.getUTCMonth() + 1)}-${pad(now.getUTCDate())} ${pad(now.getUTCHours())}:${pad(now.getUTCMinutes())}:${pad(now.getUTCSeconds())}+00:00`;

  const conversion: Record<string, unknown> = {
    conversionAction: `customers/${cid}/conversionActions/${conversionActionId}`,
    conversionDateTime: dt,
    conversionValue: 1,
    currencyCode: s.currency,
  };
  if (c.gclid) conversion.gclid = c.gclid;
  if (em) conversion.userIdentifiers = [{ hashedEmail: sha256(em) }];
  const payload = { conversions: [conversion], partialFailure: true };

  const token = await googleAccessToken(s);
  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
    "developer-token": s.googleDeveloperToken,
    "Content-Type": "application/json",
  };
  if (s.googleLoginCustomerId) headers["login-customer-id"] = s.googleLoginCustomerId.replace(/-/g, "");
  const res = await fetch(
    `https://googleads.googleapis.com/${s.googleApiVersion}/customers/${cid}:uploadClickConversions`,
    { method: "POST", headers, body: JSON.stringify(payload) },
  );
  const response = await res.json().catch(() => ({}));
  if (!res.ok) return { status: "failed", payload, response, error: response?.error?.message ?? `HTTP ${res.status}` };
  if (response?.partialFailureError) return { status: "failed", payload, response, error: response.partialFailureError.message };
  return { status: "sent", payload, response };
}
