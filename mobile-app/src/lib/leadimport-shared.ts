// Copy of server/src/lib/leadimport-shared.ts, so the app matches columns exactly as the website does. Change both together.
// Lead uploader: the fields a file can fill, and how columns from Bigin / Zoho / Meta / Excel files
// are recognised. Shared by the browser (matching screen) and the server (the import itself).

export type LeadField = { key: string; label: string; aliases: string[]; hint?: string };

/** Aliases are in priority order: the first one found in the file wins. */
export const LEAD_FIELDS: LeadField[] = [
  { key: "externalId", label: "Record ID", aliases: ["contact id", "record id", "lead id (crm)", "crm id", "id"], hint: "Lets you upload the same export again without duplicates" },
  { key: "fullName", label: "Full name", aliases: ["contact name", "full name", "full_name", "name", "lead name"] },
  { key: "firstName", label: "First name", aliases: ["first name", "first_name", "given name"] },
  { key: "lastName", label: "Last name", aliases: ["last name", "last_name", "surname", "family name"] },
  { key: "phone", label: "Mobile", aliases: ["mobile", "mobile phone", "mobile number", "phone", "phone number", "phone_number", "contact number"] },
  { key: "email", label: "Email", aliases: ["email", "email address", "e-mail", "email_address"] },
  { key: "stage", label: "Lead stage", aliases: ["lead stage", "stage", "lead status", "status"] },
  { key: "outcomeReason", label: "Outcome reason", aliases: ["outcome reason", "outcome", "reason", "lost reason"] },
  { key: "nextFollowUp", label: "Next follow-up", aliases: ["next follow-up", "next follow up", "follow-up date", "follow up date", "followup"] },
  { key: "recentContactAt", label: "Last contacted", aliases: ["recent contact time", "last contacted", "last contact time", "last activity time"] },
  { key: "stageUpdatedAt", label: "Stage updated", aliases: ["stage updated", "stage updated time"] },
  { key: "callAttempts", label: "Call attempts", aliases: ["call attempts", "calls", "no. of calls", "number of calls"] },
  { key: "owner", label: "Owner", aliases: ["contact owner", "lead owner", "owner", "assigned to", "counsellor"] },
  { key: "source", label: "Source", aliases: ["lead source", "source"] },
  { key: "enquirySource", label: "Enquiry source", aliases: ["enquiry source", "inquiry source", "enquiry channel"] },
  { key: "course", label: "Course", aliases: ["course", "program", "programme", "course of interest"] },
  { key: "whenToStart", label: "When to start", aliases: ["when to start", "start date preference"] },
  { key: "bestTimeToCall", label: "Best time to call", aliases: ["best time to call", "best time"] },
  { key: "campus", label: "Campus", aliases: ["campus", "can attend north melb", "location preference"] },
  { key: "location", label: "City / suburb", aliases: ["mailing city", "city", "suburb", "location"] },
  { key: "tags", label: "Tags", aliases: ["tag", "tags"] },
  { key: "adCampaign", label: "Ad campaign", aliases: ["ad campaign", "campaign", "campaign_name", "campaign name"] },
  { key: "adSet", label: "Ad set", aliases: ["ad set", "adset_name", "ad set name"] },
  { key: "adName", label: "Ad name", aliases: ["ad name", "ad_name"] },
  { key: "formName", label: "Form name", aliases: ["form name", "form_name"] },
  { key: "metaLeadId", label: "Meta lead ID", aliases: ["social lead id", "facebook lead id", "meta lead id", "leadgen_id"] },
  { key: "emailOptOut", label: "Email opt-out", aliases: ["email opt out", "email opt-out", "unsubscribed"] },
  { key: "description", label: "Notes", aliases: ["description", "notes", "note", "comments"] },
  { key: "createdAt", label: "Created", aliases: ["created time", "created", "created_time", "date created", "created at"] },
];

/** Columns that are system noise in CRM exports; never kept as extra details. */
export const IGNORED_COLUMN = /(\.id$)|^(created by|modified by|modified time|last activity time|unsubscribed mode|unsubscribed time|record image|layout)$/i;

export function autoMatch(headers: string[]) {
  const map: Record<string, string> = {};
  const used = new Set<string>();
  for (const f of LEAD_FIELDS) {
    for (const a of f.aliases) {
      const h = headers.find((x) => x.trim().toLowerCase() === a && !used.has(x));
      if (h) { map[f.key] = h; used.add(h); break; }
    }
  }
  return map;
}

export const looksLikeBigin = (headers: string[]) => ["contact id", "contact owner", "contact name"].every((h) => headers.some((x) => x.trim().toLowerCase() === h));

export type DateOrder = "dmy" | "mdy";

/**
 * Works out whether slash dates are day-first or month-first by looking for a part above 12.
 * Returns null when every date could be read either way.
 */
export function detectDateOrder(values: string[]): { order: DateOrder | null; example: string | null; conflict: boolean } {
  let dmy: string | null = null, mdy: string | null = null;
  for (const v of values) {
    const m = v?.trim().match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})\b/);
    if (!m) continue;
    if (+m[1] > 12 && +m[2] <= 12) dmy ??= v.trim();
    if (+m[2] > 12 && +m[1] <= 12) mdy ??= v.trim();
  }
  if (dmy && mdy) return { order: null, example: null, conflict: true };
  return { order: dmy ? "dmy" : mdy ? "mdy" : null, example: dmy ?? mdy, conflict: false };
}

export const DATE_FIELDS = ["nextFollowUp", "recentContactAt", "stageUpdatedAt", "createdAt"];

/** Excel turns long numbers into "6.28137E+12", losing the digits. */
export const isExcelDamaged = (v?: string | null) => !!v && /^\d+(\.\d+)?E\+\d+$/i.test(v.trim());

export type ImportOptions = {
  dateOrder: DateOrder;
  existing: "update" | "skip";
  keepExtras: boolean;
  /** Owner name in the file → employee id, "__new" (create an employee without sign-in) or "" (no owner). */
  owners: Record<string, string>;
  fileName?: string;
};

export type ImportRow = { fields: Record<string, string>; extras: Record<string, string>; line: number };

export type ImportResult = {
  created: number; updated: number; unchanged: number; skipped: number;
  newEmployees: string[];
  problems: { line: number; name: string; message: string }[];
};
