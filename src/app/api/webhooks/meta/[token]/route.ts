import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { db, savepoint, schema } from "@/db";
import { getSettings } from "@/lib/settings";
import { ingestLead, mapQuestion, type IncomingLead } from "@/lib/ingest";
import { asWebhookTenant } from "@/lib/tenant";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ token: string }> };

// Each company has its own URL: /api/webhooks/meta/<company webhook token>

/** Meta webhook verification handshake. */
export async function GET(req: NextRequest, { params }: Ctx) {
  const p = req.nextUrl.searchParams;
  const r = await asWebhookTenant((await params).token, async () => {
    const s = await getSettings();
    return p.get("hub.mode") === "subscribe" && !!s.metaVerifyToken && p.get("hub.verify_token") === s.metaVerifyToken;
  });
  if (r?.value) return new NextResponse(p.get("hub.challenge") ?? "", { status: 200 });
  return new NextResponse("Forbidden", { status: 403 });
}

type MetaChange = { field: string; value: { leadgen_id: string; form_id?: string; ad_id?: string; adgroup_id?: string; page_id?: string; created_time?: number } };

export async function POST(req: NextRequest, { params }: Ctx) {
  const raw = await req.text();
  const r = await asWebhookTenant((await params).token, () => handle(req, raw));
  return r ? r.value : NextResponse.json({ error: "unknown webhook" }, { status: 404 });
}

async function handle(req: NextRequest, raw: string) {
  const s = await getSettings();

  if (s.metaAppSecret) {
    const sig = req.headers.get("x-hub-signature-256") ?? "";
    const expected = "sha256=" + crypto.createHmac("sha256", s.metaAppSecret).update(raw).digest("hex");
    if (sig.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) {
      await db.insert(schema.webhookLogs).values({ platform: "meta", status: "error", payload: {}, error: "Signature mismatch" });
      return NextResponse.json({ error: "bad signature" }, { status: 401 });
    }
  }

  let body: { entry?: { changes?: MetaChange[] }[] };
  try { body = JSON.parse(raw); } catch { return NextResponse.json({ error: "bad json" }, { status: 400 }); }

  const changes = (body.entry ?? []).flatMap((e) => e.changes ?? []).filter((c) => c.field === "leadgen");
  for (const ch of changes) {
    const v = ch.value;
    const lead: IncomingLead = { source: "Meta", metaLeadId: v.leadgen_id, metaFormId: v.form_id, customFields: {} };
    let error: string | null = null;

    if (s.metaPageAccessToken) {
      try {
        const url = `https://graph.facebook.com/${s.metaApiVersion}/${v.leadgen_id}?fields=field_data,created_time,ad_name,adset_name,campaign_name,form_id&access_token=${encodeURIComponent(s.metaPageAccessToken)}`;
        const res = await fetch(url);
        const j = await res.json();
        if (!res.ok) throw new Error(j?.error?.message ?? `HTTP ${res.status}`);
        for (const f of (j.field_data ?? []) as { name: string; values: string[] }[]) {
          const val = (f.values ?? []).join(", ");
          const key = mapQuestion(f.name);
          if (key && key !== "customFields") (lead as Record<string, unknown>)[key] = val;
          else lead.customFields![f.name] = val;
        }
        lead.adName = j.ad_name; lead.adSet = j.adset_name; lead.adCampaign = j.campaign_name;
        if (j.created_time) lead.createdAt = new Date(j.created_time);
      } catch (e) {
        error = e instanceof Error ? e.message : String(e);
      }
    } else {
      error = "No page access token in Settings — lead saved with ID only.";
    }
    lead.fullName ??= `Meta lead ${v.leadgen_id}`;

    try {
      const r = await savepoint(() => ingestLead(lead));
      await db.insert(schema.webhookLogs).values({ platform: "meta", status: error ? "error" : r.status, payload: ch, error, contactId: r.contact.id });
    } catch (e) {
      await db.insert(schema.webhookLogs).values({ platform: "meta", status: "error", payload: ch, error: String(e) });
    }
  }
  // Always 200 so Meta doesn't disable the subscription.
  return NextResponse.json({ ok: true });
}
