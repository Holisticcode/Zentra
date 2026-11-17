import { NextResponse } from "next/server";
import { v1Api } from "@/lib/apikeys";
import { ingestLead } from "@/lib/ingest";
import { HttpError } from "@/lib/errors";

/** POST a lead from a website form or any other system. */
export const POST = v1Api(async (req) => {
  const b = await req.json().catch(() => null);
  if (!b || !(b.fullName || b.firstName || b.email || b.phone)) throw new HttpError(400, "Send at least a name, email or phone.");
  const r = await ingestLead({
    source: ["Meta", "Google", "Website", "Import", "Manual"].includes(b.source) ? b.source : "Website",
    fullName: b.fullName, firstName: b.firstName, lastName: b.lastName, email: b.email, phone: b.phone,
    course: b.course, enquirySource: b.enquirySource, whenToStart: b.whenToStart, bestTimeToCall: b.bestTimeToCall,
    campus: b.campus, location: b.location, adCampaign: b.campaign ?? b.adCampaign, adName: b.adName, formName: b.formName,
    customFields: typeof b.customFields === "object" ? b.customFields : undefined,
  }, "Integration");
  return NextResponse.json({ id: r.contact.id, status: r.status }, { status: r.status === "created" ? 201 : 200 });
});
