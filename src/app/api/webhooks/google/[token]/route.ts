import { NextRequest, NextResponse } from "next/server";
import { db, savepoint, schema } from "@/db";
import { getSettings } from "@/lib/settings";
import { ingestLead, mapQuestion, type IncomingLead } from "@/lib/ingest";
import { asWebhookTenant } from "@/lib/tenant";

export const dynamic = "force-dynamic";

type GoogleLead = {
  lead_id: string; google_key?: string; form_id?: number | string; campaign_id?: number | string;
  adgroup_id?: number | string; gcl_id?: string; is_test?: boolean;
  user_column_data?: { column_id?: string; column_name?: string; string_value?: string }[];
};

const COLUMN_MAP: Record<string, keyof IncomingLead> = {
  FULL_NAME: "fullName", FIRST_NAME: "firstName", LAST_NAME: "lastName",
  EMAIL: "email", WORK_EMAIL: "email", PHONE_NUMBER: "phone", WORK_PHONE: "phone",
  CITY: "location", POSTAL_CODE: "location",
};

/** Google Ads lead form webhook. Each company has its own URL: /api/webhooks/google/<company webhook token> */
export async function POST(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  let body: GoogleLead;
  try { body = await req.json(); } catch { return NextResponse.json({ error: "bad json" }, { status: 400 }); }
  const r = await asWebhookTenant((await params).token, () => handle(body));
  return r ? r.value : NextResponse.json({ error: "unknown webhook" }, { status: 404 });
}

async function handle(body: GoogleLead) {
  const s = await getSettings();

  if (!s.googleWebhookKey || body.google_key !== s.googleWebhookKey) {
    await db.insert(schema.webhookLogs).values({ platform: "google", status: "error", payload: body, error: "Webhook key mismatch" });
    return NextResponse.json({ error: "invalid key" }, { status: 401 });
  }

  const lead: IncomingLead = {
    source: "Google",
    googleLeadId: body.lead_id,
    gclid: body.gcl_id || null,
    adCampaign: body.campaign_id ? `Campaign ${body.campaign_id}` : null,
    formName: body.form_id ? `Form ${body.form_id}` : null,
    customFields: {},
  };
  for (const col of body.user_column_data ?? []) {
    const val = col.string_value ?? "";
    const key = (col.column_id && COLUMN_MAP[col.column_id]) || (col.column_name ? mapQuestion(col.column_name) : null);
    if (key && key !== "customFields") (lead as Record<string, unknown>)[key] = val;
    else lead.customFields![col.column_name ?? col.column_id ?? "field"] = val;
  }
  if (body.is_test) lead.fullName = `${lead.fullName ?? "Google test lead"} (test)`;

  try {
    const r = await savepoint(() => ingestLead(lead));
    await db.insert(schema.webhookLogs).values({ platform: "google", status: r.status, payload: body, contactId: r.contact.id });
    return NextResponse.json({ ok: true });
  } catch (e) {
    await db.insert(schema.webhookLogs).values({ platform: "google", status: "error", payload: body, error: String(e) });
    return NextResponse.json({ error: "failed" }, { status: 500 });
  }
}
