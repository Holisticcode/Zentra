// Defaults every new company starts with.
import { db, schema } from "@/db";
import { DEFAULT_ROLES } from "./permissions";
import { OUTCOME_REASONS } from "./constants";

export const ENROLLED_TEMPLATE = `Hi {{first_name}},

Congratulations — you're enrolled in {{course}} with {{company_name}}.

Over the next day you'll receive your student login and the documents to bring on your first day. If anything changes, reply to this email or call us and we'll sort it out.

See you in class,
{{owner_name}}
{{company_name}}`;

export const DECLINED_TEMPLATE = `Hi {{first_name}},

Thanks for taking the time to talk with us about {{course}}. We understand it isn't the right fit at the moment.

If your plans change, just reply to this email — we run new intakes every month and we'd be glad to help.

All the best,
{{company_name}}`;


export const COUNTRY_DEFAULTS: Record<string, { timezone: string; locale: string; currency: string; dialCode: string }> = {
  Australia: { timezone: "Australia/Melbourne", locale: "en-AU", currency: "AUD", dialCode: "61" },
  India: { timezone: "Asia/Kolkata", locale: "en-IN", currency: "INR", dialCode: "91" },
  "New Zealand": { timezone: "Pacific/Auckland", locale: "en-NZ", currency: "NZD", dialCode: "64" },
  "United Kingdom": { timezone: "Europe/London", locale: "en-GB", currency: "GBP", dialCode: "44" },
  "United States": { timezone: "America/New_York", locale: "en-US", currency: "USD", dialCode: "1" },
  Canada: { timezone: "America/Toronto", locale: "en-CA", currency: "CAD", dialCode: "1" },
  "United Arab Emirates": { timezone: "Asia/Dubai", locale: "en-AE", currency: "AED", dialCode: "971" },
  Singapore: { timezone: "Asia/Singapore", locale: "en-SG", currency: "SGD", dialCode: "65" },
};
export const COUNTRIES = Object.keys(COUNTRY_DEFAULTS);

/** Settings row + the two stage emails. Runs inside withTenant. */
export async function seedCompanyDefaults(companyName: string, country: string) {
  const c = COUNTRY_DEFAULTS[country] ?? COUNTRY_DEFAULTS.Australia;
  await db.insert(schema.settings).values({
    companyName, ...c,
    syncRules: {
      Qualified: { meta: "Qualified", google: "" },
      Enrolled: { meta: "Enrolled", google: "" },
      "Not interested": { meta: "Disqualified", google: "" },
    },
  }).onConflictDoNothing();
  for (const r of DEFAULT_ROLES) await db.insert(schema.roles).values({ name: r.name, permissions: r.permissions, isSystem: true }).onConflictDoNothing();
  await seedMasterData();
  for (const t of [
    { name: "Enrolment confirmation", triggerStage: "Enrolled", subject: "You're enrolled, {{first_name}} — welcome to {{company_name}}", body: ENROLLED_TEMPLATE },
    { name: "Thank you – not proceeding", triggerStage: "Not interested", subject: "Thanks for your interest, {{first_name}}", body: DECLINED_TEMPLATE },
  ]) {
    await db.insert(schema.emailTemplates).values(t).onConflictDoNothing();
  }
}

export const MASTER_KINDS: { kind: string; label: string; help: string }[] = [
  { kind: "department", label: "Departments", help: "Used on employees, the team dashboard and forecasts." },
  { kind: "designation", label: "Designations", help: "Job titles shown on employee cards." },
  { kind: "shift", label: "Employee shifts", help: "Working hours; sign-ins after start + grace are marked late." },
  { kind: "lead_source", label: "Lead sources", help: "Choices for a lead's enquiry source." },
  { kind: "course", label: "Courses / products", help: "Choices for a lead's course." },
  { kind: "task_type", label: "Task types", help: "Categories for tasks." },
  { kind: "lead_outcome", label: "Lead outcomes", help: "Outcome reasons people pick when a lead is enrolled, not interested or closed." },
];

const MASTER_DEFAULTS: Record<string, (string | { name: string; data: Record<string, unknown> })[]> = {
  department: ["Sales", "Marketing", "Operations", "Information Technology"],
  designation: ["Counsellor", "Team Lead", "Marketing Executive", "Manager"],
  shift: [{ name: "General", data: { start: "09:00", end: "18:00", days: [1, 2, 3, 4, 5, 6], grace: 15 } }],
  lead_source: ["Facebook", "Instagram", "Google Ads", "Website", "Referral", "Walk-in"],
  course: [],
  task_type: ["Call", "Follow-up", "Admin", "Marketing"],
  lead_outcome: OUTCOME_REASONS,
};

export async function seedMasterData() {
  for (const [kind, items] of Object.entries(MASTER_DEFAULTS)) {
    let sort = 0;
    for (const it of items) {
      const v = typeof it === "string" ? { name: it, data: {} } : it;
      await db.insert(schema.masterItems).values({ kind, name: v.name, data: v.data, sort: sort++ }).onConflictDoNothing();
    }
  }
}
