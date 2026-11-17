import { tenantApi } from "@/lib/auth";
import Papa from "papaparse";
import { db, schema } from "@/db";
import { buildOrder, buildWhere } from "@/lib/contact-query";

export const dynamic = "force-dynamic";

export const GET = tenantApi(async (req) => {
  const f = Object.fromEntries(req.nextUrl.searchParams);
  const rows = await db.query.contacts.findMany({ where: buildWhere(f), orderBy: buildOrder(f), with: { owner: { columns: schema.OWNER_COLUMNS } } });
  const iso = (d: Date | null) => (d ? d.toISOString() : "");
  const csv = Papa.unparse(
    rows.map((c) => ({
      "Contact Name": c.fullName, Mobile: c.phone ?? "", Email: c.email ?? "", "Lead Stage": c.stage,
      "Outcome Reason": c.outcomeReason ?? "", "Next Follow-up": iso(c.nextFollowUp),
      "Recent Contact Time": iso(c.recentContactAt), "Stage Updated": iso(c.stageUpdatedAt),
      "Call Attempts": c.callAttempts, Source: c.source, "Enquiry Source": c.enquirySource ?? "",
      Course: c.course ?? "", "When to Start": c.whenToStart ?? "", "Best Time to Call": c.bestTimeToCall ?? "",
      Campus: c.campus ?? "", "Ad Campaign": c.adCampaign ?? "", "Ad Set": c.adSet ?? "", "Ad Name": c.adName ?? "",
      "Meta Lead ID": c.metaLeadId ?? "", "Google Lead ID": c.googleLeadId ?? "", GCLID: c.gclid ?? "",
      "Contact Owner": c.owner?.name ?? "", Tags: c.tags.join("; "), "Email Opt Out": c.emailOptOut ? "Yes" : "",
      "Created Time": iso(c.createdAt),
    })),
  );
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="contacts-${new Date().toISOString().slice(0, 10)}.csv"`,
    },
  });
});
