import { desc, eq, ilike, or } from "drizzle-orm";
import { db, schema } from "@/db";
import { pickOwner } from "./workflow";

export type IncomingLead = {
  source: "Meta" | "Google" | "Website" | "Import" | "Manual";
  fullName?: string | null;
  firstName?: string | null;
  lastName?: string | null;
  email?: string | null;
  phone?: string | null;
  location?: string | null;
  course?: string | null;
  whenToStart?: string | null;
  bestTimeToCall?: string | null;
  campus?: string | null;
  enquirySource?: string | null;
  adCampaign?: string | null;
  adSet?: string | null;
  adName?: string | null;
  formName?: string | null;
  metaLeadId?: string | null;
  metaFormId?: string | null;
  googleLeadId?: string | null;
  gclid?: string | null;
  customFields?: Record<string, string>;
  createdAt?: Date;
};

/** Map free-text form questions onto known fields by keyword. */
export function mapQuestion(question: string): keyof IncomingLead | null {
  const q = question.toLowerCase();
  if (/(full.?name|^name$)/.test(q)) return "fullName";
  if (/first.?name/.test(q)) return "firstName";
  if (/last.?name|surname/.test(q)) return "lastName";
  if (/e-?mail/.test(q)) return "email";
  if (/phone|mobile/.test(q)) return "phone";
  if (/when.*(start|begin)/.test(q)) return "whenToStart";
  if (/best.*time|time.*call/.test(q)) return "bestTimeToCall";
  if (/campus|attend|location.*class/.test(q)) return "campus";
  if (/course|program|qualification/.test(q)) return "course";
  if (/city|suburb|postcode|post_code|zip/.test(q)) return "location";
  return null;
}

/**
 * Creates a contact from an inbound lead. De-duplicates on platform lead ID;
 * a repeat enquiry from a known email/phone is logged on the existing contact.
 */
export async function ingestLead(lead: IncomingLead, actor = "System", ownerOverride?: string | null) {
  const C = schema.contacts;
  if (lead.metaLeadId) {
    const dup = await db.query.contacts.findFirst({ where: eq(C.metaLeadId, lead.metaLeadId) });
    if (dup) return { contact: dup, status: "duplicate" as const };
  }
  if (lead.googleLeadId) {
    const dup = await db.query.contacts.findFirst({ where: eq(C.googleLeadId, lead.googleLeadId) });
    if (dup) return { contact: dup, status: "duplicate" as const };
  }

  const name =
    lead.fullName?.trim() ||
    [lead.firstName, lead.lastName].filter(Boolean).join(" ").trim() ||
    lead.email?.split("@")[0] ||
    lead.phone ||
    "Unknown lead";
  const parts = name.split(/\s+/);
  const detail = [lead.adCampaign, lead.adName, lead.formName].filter(Boolean).join(" · ") || null;

  const conds = [
    lead.email?.trim() ? ilike(C.email, lead.email.trim().replace(/[%_\\]/g, "\\$&")) : undefined,
    lead.phone?.trim() ? eq(C.phone, lead.phone.trim()) : undefined,
  ].filter(Boolean);
  if (conds.length) {
    const existing = await db.query.contacts.findFirst({ where: or(...conds), orderBy: desc(C.createdAt) });
    if (existing) {
      await db.insert(schema.activities).values({
        contactId: existing.id, type: "created", actor, title: `Enquired again via ${lead.source}`, detail,
      });
      await db.update(C).set({
        gclid: existing.gclid ?? lead.gclid ?? null,
        metaLeadId: existing.metaLeadId ?? lead.metaLeadId ?? null,
        googleLeadId: existing.googleLeadId ?? lead.googleLeadId ?? null,
        nextFollowUp: new Date(),
      }).where(eq(C.id, existing.id));
      return { contact: existing, status: "merged" as const };
    }
  }

  const ownerId = ownerOverride ?? (await pickOwner());
  const [contact] = await db.insert(C).values({
    fullName: name,
    firstName: lead.firstName ?? parts[0],
    lastName: lead.lastName ?? (parts.slice(1).join(" ") || null),
    email: lead.email?.trim() || null,
    phone: lead.phone?.trim() || null,
    location: lead.location ?? null,
    course: lead.course ?? null,
    whenToStart: lead.whenToStart ?? null,
    bestTimeToCall: lead.bestTimeToCall ?? null,
    campus: lead.campus ?? null,
    source: lead.source,
    enquirySource: lead.enquirySource ?? (lead.source === "Meta" ? "Facebook / Instagram" : lead.source === "Google" ? "Google Ads" : null),
    adCampaign: lead.adCampaign ?? null,
    adSet: lead.adSet ?? null,
    adName: lead.adName ?? null,
    formName: lead.formName ?? null,
    metaLeadId: lead.metaLeadId ?? null,
    metaFormId: lead.metaFormId ?? null,
    googleLeadId: lead.googleLeadId ?? null,
    gclid: lead.gclid ?? null,
    customFields: lead.customFields ?? {},
    ownerId,
    createdAt: lead.createdAt ?? new Date(),
    stage: "New",
    nextFollowUp: new Date(),
  }).returning();
  await db.insert(schema.activities).values({
    contactId: contact.id, type: "created", actor, title: `Lead captured from ${lead.source}`, detail,
  });
  return { contact, status: "created" as const };
}
