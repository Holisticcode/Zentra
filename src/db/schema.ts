import { relations, sql } from "drizzle-orm";
import { bigint, bigserial, boolean, date, doublePrecision, integer, jsonb, numeric, pgTableCreator, primaryKey, serial, text, timestamp } from "drizzle-orm/pg-core";

/**
 * Every table is prefixed zentra_ so it can never clash with another app's tables.
 *
 * The database structure itself (including tenant isolation: row-level security, composite
 * foreign keys) is defined by the SQL files in src/db/migrations — this file describes it for
 * queries and types. Keep the two in step.
 */
const pgTable = pgTableCreator((name) => `zentra_${name}`);

/** Company that owns the row. Filled in by the database from the request's company; never set by hand. */
const tenantId = () => integer("tenant_id").notNull().default(sql`nullif(current_setting('app.tenant_id', true), '')::integer`);

const id = () => text("id").primaryKey().$defaultFn(() => crypto.randomUUID());
const ts = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });

export type SyncRules = Record<string, { meta?: string; google?: string }>;

// ------------------------------------------------------------------ platform (no company data)

/** A licence: one company using Zentra. */
export const tenants = pgTable("tenants", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  licenceKey: text("licence_key").notNull().unique(),
  country: text("country").notNull().default("Australia"),
  plan: text("plan").notNull().default("Starter"),
  maxUsers: integer("max_users").notNull().default(5),
  validUntil: date("valid_until", { mode: "string" }).notNull(),
  status: text("status").notNull().default("active"), // active | suspended
  pausedFrom: date("paused_from", { mode: "string" }),
  pausedUntil: date("paused_until", { mode: "string" }), // resumes on this day
  pauseReason: text("pause_reason"),
/** How this company pays: how often, the price for each frequency, and where to send a bank transfer. */
billingFrequency: text("billing_frequency").notNull().default("monthly"), // monthly | quarterly | yearly | five_year
billingCurrency: text("billing_currency").notNull().default("INR"),
priceMonthly: numeric("price_monthly", { precision: 12, scale: 2 }),
priceQuarterly: numeric("price_quarterly", { precision: 12, scale: 2 }),
priceYearly: numeric("price_yearly", { precision: 12, scale: 2 }),
priceFiveYear: numeric("price_five_year", { precision: 12, scale: 2 }),
bankDetails: text("bank_details"),
oneTimeCost: numeric("one_time_cost", { precision: 12, scale: 2 }),
oneTimeLabel: text("one_time_label"),
oneTimePaid: boolean("one_time_paid").notNull().default(false),
  notes: text("notes"),
  selfSignup: boolean("self_signup").notNull().default(false), // made with "Create account" in the phone app; emails not confirmed
  publicId: text("public_id").notNull().unique(),
  webhookToken: text("webhook_token").notNull().unique(),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow().$onUpdate(() => new Date()),
});

export const platformAdmins = pgTable("platform_admins", {
  id: id(),
  name: text("name").notNull(),
  email: text("email").notNull(),
  passwordHash: text("password_hash").notNull(),
  active: boolean("active").notNull().default(true),
  sessionVersion: integer("session_version").notNull().default(1),
  lastLoginAt: ts("last_login_at"),
  createdAt: ts("created_at").notNull().defaultNow(),
});

/** A person who can sign in. Their membership of each company is a team member row (user_id). */
export const users = pgTable("users", {
  id: id(),
  email: text("email").notNull(),
  name: text("name").notNull(),
  passwordHash: text("password_hash").notNull(),
  passwordEnc: text("password_enc"), // encrypted copy, so platform admins can show it
  sessionVersion: integer("session_version").notNull().default(1),
  lastTenantId: integer("last_tenant_id"),
  lastLoginAt: ts("last_login_at"),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const auditLog = pgTable("audit_log", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  at: ts("at").notNull().defaultNow(),
  actor: text("actor").notNull(),
  action: text("action").notNull(),
  tenantId: integer("tenant_id"),
  detail: text("detail"),
});

/** Every licence payment, online (Cashfree) or recorded by hand. Platform-only: keyed by licence_id, not tenant_id. */
export const licencePayments = pgTable("licence_payments", {
id: id(),
licenceId: integer("licence_id").notNull(),
frequency: text("frequency").notNull(),
months: integer("months").notNull(),
amount: numeric("amount", { precision: 12, scale: 2 }).notNull(),
oneTimeAmount: numeric("one_time_amount", { precision: 12, scale: 2 }).notNull().default("0"),
currency: text("currency").notNull(),
method: text("method").notNull().default("cashfree"), // cashfree | bank | cash | upi | other
status: text("status").notNull().default("pending"), // pending | paid
reference: text("reference"),
linkId: text("link_id"),
linkUrl: text("link_url"),
note: text("note"),
recordedBy: text("recorded_by"),
periodFrom: date("period_from", { mode: "string" }),
periodTo: date("period_to", { mode: "string" }),
paidAt: ts("paid_at"),
customUntil: date("custom_until", { mode: "string" }), // frequency "custom": the new valid-until date
nexoraStatus: text("nexora_status"), // null = to send | sent | failed | skipped
nexoraRef: text("nexora_ref"),
nexoraError: text("nexora_error"),
nexoraTries: integer("nexora_tries").notNull().default(0),
createdAt: ts("created_at").notNull().defaultNow(),
});

// ------------------------------------------------------------------ company data (row-level security)

/** One row per company. */
export const settings = pgTable("settings", {
  tenantId: tenantId().primaryKey(),
  companyName: text("company_name").notNull().default("Zentra"),
  logoDataUrl: text("logo_data_url"),
  brandColor: text("brand_color").notNull().default("#5B47E0"),
  timezone: text("timezone").notNull().default("Australia/Melbourne"),
  locale: text("locale").notNull().default("en-AU"),
  currency: text("currency").notNull().default("AUD"),
  dialCode: text("dial_code").notNull().default("61"),
  onedriveTokenEnc: text("onedrive_token_enc"), onedriveAccount: text("onedrive_account"),
  backupFrequency: text("backup_frequency").notNull().default("off"), backupKeep: integer("backup_keep").notNull().default(12),
  backupFolder: text("backup_folder").notNull().default("Zentra backups"),
  backupLastAt: ts("backup_last_at"), backupLastStatus: text("backup_last_status"),

  emailEnabled: boolean("email_enabled").notNull().default(false),
  smtpHost: text("smtp_host"),
  smtpPort: integer("smtp_port").default(587),
  smtpSecure: boolean("smtp_secure").notNull().default(false),
  smtpUser: text("smtp_user"),
  smtpPass: text("smtp_pass"),
  emailFromName: text("email_from_name"),
  emailFrom: text("email_from"),
  emailReplyTo: text("email_reply_to"),

  metaEnabled: boolean("meta_enabled").notNull().default(false),
  metaVerifyToken: text("meta_verify_token"),
  metaAppSecret: text("meta_app_secret"),
  metaPageAccessToken: text("meta_page_access_token"),
  metaDatasetId: text("meta_dataset_id"),
  metaCapiToken: text("meta_capi_token"),
  metaApiVersion: text("meta_api_version").notNull().default("v21.0"),
  metaTestEventCode: text("meta_test_event_code"),

  googleEnabled: boolean("google_enabled").notNull().default(false),
  googleWebhookKey: text("google_webhook_key"),
  googleDeveloperToken: text("google_developer_token"),
  googleClientId: text("google_client_id"),
  googleClientSecret: text("google_client_secret"),
  googleRefreshToken: text("google_refresh_token"),
  googleCustomerId: text("google_customer_id"),
  googleLoginCustomerId: text("google_login_customer_id"),
  googleApiVersion: text("google_api_version").notNull().default("v21"),

  /** Stage -> conversion event pushed back to the ad platform, e.g. { Enrolled: { meta: "Enrolled", google: "123456" } } */
  driveRefreshToken: text("drive_refresh_token"),
  driveAccount: text("drive_account"),
  driveFolderId: text("drive_folder_id"),
  syncRules: jsonb("sync_rules").$type<SyncRules>().notNull().default({}),
  updatedAt: ts("updated_at").notNull().defaultNow().$onUpdate(() => new Date()),
});

export const teamMembers = pgTable("team_members", {
  id: id(),
  tenantId: tenantId(),
  name: text("name").notNull(),
  email: text("email"),
  color: text("color").notNull().default("#64748B"),
  active: boolean("active").notNull().default(true),
  role: text("role").notNull().default("member"), // owner | admin | member
  canLogin: boolean("can_login").notNull().default(false),
  passwordHash: text("password_hash"),
  sessionVersion: integer("session_version").notNull().default(1),
  lastLoginAt: ts("last_login_at"),
  phone: text("phone"),
  employeeCode: text("employee_code"),
  designationId: text("designation_id"),
  departmentId: text("department_id"),
  shiftId: text("shift_id"),
  managerId: text("manager_id"),
  roleId: text("role_id"),
  joinedOn: date("joined_on", { mode: "string" }),
  userId: text("user_id"),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const contacts = pgTable(
  "contacts",
  {
    id: id(),
    tenantId: tenantId(),
    firstName: text("first_name"),
    lastName: text("last_name"),
    fullName: text("full_name").notNull(),
    email: text("email"),
    phone: text("phone"),
    emailOptOut: boolean("email_opt_out").notNull().default(false),

    stage: text("stage").notNull().default("New"),
    outcomeReason: text("outcome_reason"),
    nextFollowUp: ts("next_follow_up"),
    recentContactAt: ts("recent_contact_at"),
    stageUpdatedAt: ts("stage_updated_at").notNull().defaultNow(),
    callAttempts: integer("call_attempts").notNull().default(0),

    source: text("source").notNull().default("Manual"),
    enquirySource: text("enquiry_source"),
    course: text("course"),
    whenToStart: text("when_to_start"),
    bestTimeToCall: text("best_time_to_call"),
    campus: text("campus"),
    location: text("location"),
    description: text("description"),
    tags: text("tags").array().notNull().default(sql`'{}'::text[]`),

    adCampaign: text("ad_campaign"),
    adSet: text("ad_set"),
    adName: text("ad_name"),
    formName: text("form_name"),
    metaLeadId: text("meta_lead_id"),
    metaFormId: text("meta_form_id"),
    googleLeadId: text("google_lead_id"),
    gclid: text("gclid"),
    amount: numeric("amount", { precision: 14, scale: 2 }),
    customFields: jsonb("custom_fields").$type<Record<string, string>>().notNull().default({}),
    /** ID in the system this lead was imported from (Bigin "Contact Id"); re-imports update by it. */
    externalId: text("external_id"),

    ownerId: text("owner_id"),
    createdAt: ts("created_at").notNull().defaultNow(),
    updatedAt: ts("updated_at").notNull().defaultNow().$onUpdate(() => new Date()),
  }
);

export const notes = pgTable("notes", {
  id: id(),
  tenantId: tenantId(),
  contactId: text("contact_id").notNull(),
  body: text("body").notNull(),
  author: text("author").notNull().default("You"),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const activities = pgTable(
  "activities",
  {
    id: id(),
    tenantId: tenantId(),
    contactId: text("contact_id").notNull(),
    type: text("type").notNull(), // created | call | stage | field | email | sync | note
    title: text("title").notNull(),
    detail: text("detail"),
    actor: text("actor").notNull().default("System"),
    createdAt: ts("created_at").notNull().defaultNow(),
  }
);

export const emailTemplates = pgTable("email_templates", {
  id: id(),
  tenantId: tenantId(),
  name: text("name").notNull(),
  triggerStage: text("trigger_stage"),
  subject: text("subject").notNull(),
  body: text("body").notNull(),
  enabled: boolean("enabled").notNull().default(true),
  updatedAt: ts("updated_at").notNull().defaultNow().$onUpdate(() => new Date()),
});

export const emailLogs = pgTable("email_logs", {
  id: id(),
  tenantId: tenantId(),
  contactId: text("contact_id"),
  template: text("template"),
  to: text("to").notNull(),
  subject: text("subject").notNull(),
  body: text("body").notNull(),
  status: text("status").notNull(), // sent | failed | preview
  error: text("error"),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const syncEvents = pgTable(
  "sync_events",
  {
    id: id(),
    tenantId: tenantId(),
    contactId: text("contact_id").notNull(),
    platform: text("platform").notNull(), // meta | google
    stage: text("stage").notNull(),
    eventName: text("event_name").notNull(),
    status: text("status").notNull().default("pending"), // pending | sent | failed | skipped
    attempts: integer("attempts").notNull().default(0),
    payload: jsonb("payload"),
    response: jsonb("response"),
    error: text("error"),
    createdAt: ts("created_at").notNull().defaultNow(),
    updatedAt: ts("updated_at").notNull().defaultNow().$onUpdate(() => new Date()),
  }
);

export const webhookLogs = pgTable("webhook_logs", {
  id: id(),
  tenantId: tenantId(),
  platform: text("platform").notNull(),
  status: text("status").notNull(), // created | merged | duplicate | error
  payload: jsonb("payload").notNull(),
  error: text("error"),
  contactId: text("contact_id"),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const teamRelations = relations(teamMembers, ({ many }) => ({ contacts: many(contacts) }));
export const contactRelations = relations(contacts, ({ one, many }) => ({
  owner: one(teamMembers, { fields: [contacts.ownerId], references: [teamMembers.id] }),
  notes: many(notes),
  activities: many(activities),
  emails: many(emailLogs),
  syncEvents: many(syncEvents),
}));
export const noteRelations = relations(notes, ({ one }) => ({ contact: one(contacts, { fields: [notes.contactId], references: [contacts.id] }) }));
export const activityRelations = relations(activities, ({ one }) => ({ contact: one(contacts, { fields: [activities.contactId], references: [contacts.id] }) }));
export const emailLogRelations = relations(emailLogs, ({ one }) => ({ contact: one(contacts, { fields: [emailLogs.contactId], references: [contacts.id] }) }));
export const syncRelations = relations(syncEvents, ({ one }) => ({ contact: one(contacts, { fields: [syncEvents.contactId], references: [contacts.id] }) }));

export type Settings = typeof settings.$inferSelect;
export type Tenant = typeof tenants.$inferSelect;
export type Contact = typeof contacts.$inferSelect;
/** Team member as the app shows it — never includes the password hash. */
export type TeamMember = Omit<typeof teamMembers.$inferSelect, "passwordHash" | "sessionVersion" | "tenantId" | "userId">;
/** Use for every `with: { owner: … }` so sign-in data never leaves the server. */
export const OWNER_COLUMNS = { id: true, name: true, email: true, color: true, active: true, role: true, canLogin: true, lastLoginAt: true, createdAt: true, phone: true, employeeCode: true, designationId: true, departmentId: true, shiftId: true, managerId: true, roleId: true, joinedOn: true } as const;
export type SyncEvent = typeof syncEvents.$inferSelect;

// ------------------------------------------------------------------ workspace modules (migration 0003)

export const masterItems = pgTable("master_items", {
  id: id(), tenantId: tenantId(),
  kind: text("kind").notNull(), // designation | department | shift | lead_source | task_type | course | lead_outcome
  name: text("name").notNull(),
  data: jsonb("data").$type<Record<string, unknown>>().notNull().default({}),
  sort: integer("sort").notNull().default(0),
  active: boolean("active").notNull().default(true),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const roles = pgTable("roles", {
  id: id(), tenantId: tenantId(),
  name: text("name").notNull(),
  permissions: jsonb("permissions").$type<Record<string, number>>().notNull().default({}),
  isSystem: boolean("is_system").notNull().default(false),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const projects = pgTable("projects", {
  id: id(), tenantId: tenantId(),
  name: text("name").notNull(), color: text("color").notNull().default("#5B47E0"), description: text("description"),
  archived: boolean("archived").notNull().default(false),
  status: text("status").notNull().default("live"), ownerId: text("owner_id"), clientName: text("client_name"),
  priority: text("priority").notNull().default("normal"),
  code: text("code"), startDate: date("start_date", { mode: "string" }), endDate: date("end_date", { mode: "string" }),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const issueStatuses = pgTable("issue_statuses", {
  id: id(), tenantId: tenantId(),
  name: text("name").notNull(), color: text("color").notNull().default("#64748B"),
  done: boolean("done").notNull().default(false), ownerOnly: boolean("owner_only").notNull().default(false),
  sort: integer("sort").notNull().default(0),
});

export const issues = pgTable("issues", {
  id: id(), tenantId: tenantId(),
  projectId: text("project_id").notNull(), n: integer("n").notNull(), title: text("title").notNull(),
  ownerRemarks: text("owner_remarks"), teamRemarks: text("team_remarks"), dueDate: date("due_date", { mode: "string" }),
  statusId: text("status_id"), assignee: text("assignee"), raisedBy: text("raised_by"), raisedByName: text("raised_by_name").notNull(),
  completedAt: ts("completed_at"), createdAt: ts("created_at").notNull().defaultNow(), updatedAt: ts("updated_at").notNull().defaultNow(),
});

export const issueEvents = pgTable("issue_events", {
  id: id(), tenantId: tenantId(),
  issueId: text("issue_id").notNull(), byName: text("by_name").notNull(), byRef: text("by_ref"),
  kind: text("kind").notNull().default("comment"), body: text("body").notNull(),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const issueShares = pgTable("issue_shares", {
  id: id(), tenantId: tenantId(),
  projectId: text("project_id").notNull(), email: text("email").notNull(), app: text("app").notNull().default("zentra"),
  userId: text("user_id"), name: text("name"), status: text("status").notNull().default("pending"),
  invitedBy: text("invited_by"), invitedByName: text("invited_by_name").notNull(),
  createdAt: ts("created_at").notNull().defaultNow(), respondedAt: ts("responded_at"), lastSeenAt: ts("last_seen_at"),
});

export const tasks = pgTable("tasks", {
  id: id(), tenantId: tenantId(),
  title: text("title").notNull(), description: text("description"),
  projectId: text("project_id"), typeId: text("type_id"), contactId: text("contact_id"), createdBy: text("created_by"),
  status: text("status").notNull().default("todo"),
  priority: text("priority").notNull().default("normal"),
  startDate: date("start_date", { mode: "string" }), dueDate: date("due_date", { mode: "string" }),
  closedAt: ts("closed_at"),
  sort: doublePrecision("sort").notNull().default(0),
  /** Repeating: "day" | "weekday" | "week" | "month", every N, optionally until a date. */
  repeatUnit: text("repeat_unit"), repeatEvery: integer("repeat_every").notNull().default(1), repeatUntil: date("repeat_until", { mode: "string" }),
  repeatedFrom: text("repeated_from"),
  /** Time taken: from when it was first assigned until it was done or closed. */
  assignedAt: ts("assigned_at"), completedAt: ts("completed_at"),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow().$onUpdate(() => new Date()),
});

export const taskAssignees = pgTable("task_assignees", {
  tenantId: tenantId(), taskId: text("task_id").notNull(), memberId: text("member_id").notNull(),
}, (t) => [primaryKey({ columns: [t.tenantId, t.taskId, t.memberId] })]);

export const timeEntries = pgTable("time_entries", {
  id: id(), tenantId: tenantId(),
  taskId: text("task_id").notNull(), memberId: text("member_id").notNull(),
  startedAt: ts("started_at").notNull().defaultNow(), endedAt: ts("ended_at"),
});

export const taskComments = pgTable("task_comments", {
  id: id(), tenantId: tenantId(),
  taskId: text("task_id").notNull(), memberId: text("member_id"), author: text("author").notNull(), body: text("body").notNull(),
  createdAt: ts("created_at").notNull().defaultNow(), editedAt: ts("edited_at"),
});

export const attendance = pgTable("attendance", {
  tenantId: tenantId(), memberId: text("member_id").notNull(), day: date("day", { mode: "string" }).notNull(),
  signedInAt: ts("signed_in_at").notNull(), signedOutAt: ts("signed_out_at"), lastSeenAt: ts("last_seen_at").notNull(),
  lastState: text("last_state").notNull().default("active"),
  workedSec: integer("worked_sec").notNull().default(0), awaySec: integer("away_sec").notNull().default(0),
}, (t) => [primaryKey({ columns: [t.tenantId, t.memberId, t.day] })]);

export const events = pgTable("events", {
  id: id(), tenantId: tenantId(),
  title: text("title").notNull(), type: text("type").notNull().default("meeting"),
  startsAt: ts("starts_at").notNull(), endsAt: ts("ends_at").notNull(), allDay: boolean("all_day").notNull().default(false),
  location: text("location"), description: text("description"), contactId: text("contact_id"), createdBy: text("created_by"),
  reminderMin: integer("reminder_min").default(15), remindedAt: ts("reminded_at"),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const eventAttendees = pgTable("event_attendees", {
  tenantId: tenantId(), eventId: text("event_id").notNull(), memberId: text("member_id").notNull(),
}, (t) => [primaryKey({ columns: [t.tenantId, t.eventId, t.memberId] })]);

export const notifications = pgTable("notifications", {
  id: id(), tenantId: tenantId(), memberId: text("member_id").notNull(),
  kind: text("kind").notNull(), title: text("title").notNull(), body: text("body"), link: text("link"),
  dedupeKey: text("dedupe_key"), readAt: ts("read_at"),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const channels = pgTable("channels", {
  id: id(), tenantId: tenantId(),
  kind: text("kind").notNull(), name: text("name"), directKey: text("direct_key"),
  createdBy: text("created_by"), lastMessageAt: ts("last_message_at"),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const channelMembers = pgTable("channel_members", {
  tenantId: tenantId(), channelId: text("channel_id").notNull(), memberId: text("member_id").notNull(),
  lastReadAt: ts("last_read_at").notNull().defaultNow(), isAdmin: boolean("is_admin").notNull().default(false),
}, (t) => [primaryKey({ columns: [t.tenantId, t.channelId, t.memberId] })]);

export const messages = pgTable("messages", {
  id: id(), tenantId: tenantId(),
  channelId: text("channel_id").notNull(), memberId: text("member_id"), body: text("body").notNull(),
  attachment: jsonb("attachment").$type<{ id: string; name: string; size: number; mime: string | null } | null>(),
  mentions: text("mentions").array().notNull().default(sql`'{}'::text[]`),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const calls = pgTable("calls", {
  id: id(), tenantId: tenantId(),
  contactId: text("contact_id"), memberId: text("member_id"),
  direction: text("direction").notNull().default("outbound"),
  fromNumber: text("from_number"), toNumber: text("to_number"),
  startedAt: ts("started_at").notNull().defaultNow(), durationSec: integer("duration_sec").notNull().default(0),
  outcome: text("outcome"), recordingUrl: text("recording_url"), summary: text("summary"),
  provider: text("provider").notNull().default("manual"), externalId: text("external_id"),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const revenue = pgTable("revenue", {
  id: id(), tenantId: tenantId(),
  contactId: text("contact_id"), memberId: text("member_id"),
  amount: numeric("amount", { precision: 14, scale: 2 }).notNull(), currency: text("currency"),
  receivedOn: date("received_on", { mode: "string" }).notNull(),
  source: text("source").notNull().default("manual"), reference: text("reference"), note: text("note"),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const targets = pgTable("targets", {
  id: id(), tenantId: tenantId(),
  period: text("period").notNull(), metric: text("metric").notNull(),
  scope: text("scope").notNull().default("company"), scopeId: text("scope_id").notNull().default(""),
  value: numeric("value", { precision: 14, scale: 2 }).notNull(), note: text("note"), setBy: text("set_by"),
  updatedAt: ts("updated_at").notNull().defaultNow().$onUpdate(() => new Date()),
});

export const campaignSpend = pgTable("campaign_spend", {
  id: id(), tenantId: tenantId(),
  campaign: text("campaign").notNull(), period: text("period").notNull(),
  amount: numeric("amount", { precision: 14, scale: 2 }).notNull(),
  updatedAt: ts("updated_at").notNull().defaultNow().$onUpdate(() => new Date()),
});

export const apiKeys = pgTable("api_keys", {
  id: id(), tenantId: tenantId(),
  name: text("name").notNull(), prefix: text("prefix").notNull(), keyHash: text("key_hash").notNull(),
  createdBy: text("created_by"), lastUsedAt: ts("last_used_at"), revokedAt: ts("revoked_at"),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const documents = pgTable("documents", {
  id: id(), tenantId: tenantId(),
  name: text("name").notNull(), mime: text("mime"), size: bigint("size", { mode: "number" }).notNull().default(0),
  storage: text("storage").notNull().default("local"),
  path: text("path"), driveFileId: text("drive_file_id"), webLink: text("web_link"), folder: text("folder"),
  contactId: text("contact_id"), uploadedBy: text("uploaded_by"),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const mailAccounts = pgTable("mail_accounts", {
  id: id(), tenantId: tenantId(), memberId: text("member_id").notNull(),
  email: text("email").notNull(), displayName: text("display_name"),
  imapHost: text("imap_host").notNull(), imapPort: integer("imap_port").notNull().default(993), imapSecure: boolean("imap_secure").notNull().default(true),
  smtpHost: text("smtp_host").notNull(), smtpPort: integer("smtp_port").notNull().default(465), smtpSecure: boolean("smtp_secure").notNull().default(true),
  username: text("username").notNull(), passwordEnc: text("password_enc").notNull(),
  syncState: jsonb("sync_state").$type<Record<string, { uidValidity: string; lastUid: number }>>().notNull().default({}),
  lastSyncAt: ts("last_sync_at"), lastError: text("last_error"), active: boolean("active").notNull().default(true),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const mailMessages = pgTable("mail_messages", {
  id: id(), tenantId: tenantId(),
  accountId: text("account_id").notNull(), memberId: text("member_id").notNull(),
  folder: text("folder").notNull(), uid: bigint("uid", { mode: "number" }).notNull(),
  messageId: text("message_id"), inReplyTo: text("in_reply_to"), threadKey: text("thread_key"),
  fromAddr: text("from_addr"), fromName: text("from_name"),
  toAddrs: jsonb("to_addrs").$type<string[]>().notNull().default([]), ccAddrs: jsonb("cc_addrs").$type<string[]>().notNull().default([]),
  subject: text("subject"), sentAt: ts("sent_at"), snippet: text("snippet"), textBody: text("text_body"), htmlBody: text("html_body"),
  hasAttachments: boolean("has_attachments").notNull().default(false), seen: boolean("seen").notNull().default(false),
  contactId: text("contact_id"),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export type Task = typeof tasks.$inferSelect;
export type MasterItem = typeof masterItems.$inferSelect;
export type Role = typeof roles.$inferSelect;
export type CalEvent = typeof events.$inferSelect;

export const todos = pgTable("todos", {
  id: id(), tenantId: tenantId(),
  title: text("title").notNull(), memberId: text("member_id").notNull(), createdBy: text("created_by"),
  dueDate: date("due_date", { mode: "string" }), remarks: text("remarks"), critical: boolean("critical").notNull().default(false),
  status: text("status").notNull().default("open"), doneAt: ts("done_at"),
  remindAt: ts("remind_at"), remindedAt: ts("reminded_at"),
  autoKey: text("auto_key"), // set on to-dos Zentra makes itself (e.g. "zentra-pay:2026-12-31:<member>")
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const projectMembers = pgTable("project_members", {
  tenantId: tenantId(), projectId: text("project_id").notNull(), memberId: text("member_id").notNull(),
}, (t) => [primaryKey({ columns: [t.tenantId, t.projectId, t.memberId] })]);

export const planItems = pgTable("plan_items", {
  id: id(), tenantId: tenantId(),
  projectId: text("project_id").notNull(), day: date("day", { mode: "string" }).notNull(),
  kind: text("kind").notNull().default("post"), title: text("title").notNull(), notes: text("notes"), atTime: text("at_time"),
  done: boolean("done").notNull().default(false),
  remindAt: ts("remind_at"), remindedAt: ts("reminded_at"),
  createdBy: text("created_by"), sort: doublePrecision("sort").notNull().default(0),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const planDays = pgTable("plan_days", {
  tenantId: tenantId(), projectId: text("project_id").notNull(), day: date("day", { mode: "string" }).notNull(),
  managerBy: text("manager_by"), managerAt: ts("manager_at"), clientBy: text("client_by"), clientAt: ts("client_at"),
  note: text("note"), remindAt: ts("remind_at"), remindedAt: ts("reminded_at"),
}, (t) => [primaryKey({ columns: [t.tenantId, t.projectId, t.day] })]);

export const planShares = pgTable("plan_shares", {
  id: id(), tenantId: tenantId(),
  projectId: text("project_id").notNull(), tokenHash: text("token_hash").notNull(),
  name: text("name").notNull(), email: text("email"), canApprove: boolean("can_approve").notNull().default(true),
  createdBy: text("created_by"), createdAt: ts("created_at").notNull().defaultNow(),
  revokedAt: ts("revoked_at"), lastViewedAt: ts("last_viewed_at"),
});
