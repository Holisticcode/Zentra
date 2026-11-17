import { NextResponse } from "next/server";
import { db, schema } from "@/db";
import { ingestLead } from "@/lib/ingest";
import { tenantApi } from "@/lib/auth";

/** Creates a sample lead as if it came from Meta or Google — for checking the flow end to end. */
export const POST = tenantApi(async (req, me) => {
  const { platform } = await req.json();
  const n = Math.floor(Math.random() * 9000 + 1000);
  const r = await ingestLead(
    platform === "google"
      ? { source: "Google", fullName: `Test Lead ${n}`, email: `test.${n}@example.com`, phone: `+61400${n}00`, googleLeadId: `test-${Date.now()}`, gclid: `test-gclid-${n}`, adCampaign: "Test campaign", formName: "Test form" }
      : { source: "Meta", fullName: `Test Lead ${n}`, email: `test.${n}@example.com`, phone: `+61400${n}00`, metaLeadId: String(Date.now()), adCampaign: "Test campaign", adName: "Test ad", formName: "Test form" },
    me.name,
  );
  await db.insert(schema.webhookLogs).values({ platform, status: r.status, payload: { test: true }, contactId: r.contact.id });
  return NextResponse.json({ id: r.contact.id, status: r.status });
});
