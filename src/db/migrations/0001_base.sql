-- Zentra base structure (single-company version). Safe on databases created by earlier versions.


CREATE TABLE IF NOT EXISTS "zentra_activities" (
	"id" text PRIMARY KEY NOT NULL,
	"contact_id" text NOT NULL,
	"type" text NOT NULL,
	"title" text NOT NULL,
	"detail" text,
	"actor" text DEFAULT 'System' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "zentra_contacts" (
	"id" text PRIMARY KEY NOT NULL,
	"first_name" text,
	"last_name" text,
	"full_name" text NOT NULL,
	"email" text,
	"phone" text,
	"email_opt_out" boolean DEFAULT false NOT NULL,
	"stage" text DEFAULT 'New' NOT NULL,
	"outcome_reason" text,
	"next_follow_up" timestamp with time zone,
	"recent_contact_at" timestamp with time zone,
	"stage_updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"call_attempts" integer DEFAULT 0 NOT NULL,
	"source" text DEFAULT 'Manual' NOT NULL,
	"enquiry_source" text,
	"course" text,
	"when_to_start" text,
	"best_time_to_call" text,
	"campus" text,
	"location" text,
	"description" text,
	"tags" text[] DEFAULT '{}'::text[] NOT NULL,
	"ad_campaign" text,
	"ad_set" text,
	"ad_name" text,
	"form_name" text,
	"meta_lead_id" text,
	"meta_form_id" text,
	"google_lead_id" text,
	"gclid" text,
	"custom_fields" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"owner_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "zentra_contacts_meta_lead_id_unique" UNIQUE("meta_lead_id"),
	CONSTRAINT "zentra_contacts_google_lead_id_unique" UNIQUE("google_lead_id")
);

CREATE TABLE IF NOT EXISTS "zentra_email_logs" (
	"id" text PRIMARY KEY NOT NULL,
	"contact_id" text,
	"template" text,
	"to" text NOT NULL,
	"subject" text NOT NULL,
	"body" text NOT NULL,
	"status" text NOT NULL,
	"error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "zentra_email_templates" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"trigger_stage" text,
	"subject" text NOT NULL,
	"body" text NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "zentra_email_templates_trigger_stage_unique" UNIQUE("trigger_stage")
);

CREATE TABLE IF NOT EXISTS "zentra_notes" (
	"id" text PRIMARY KEY NOT NULL,
	"contact_id" text NOT NULL,
	"body" text NOT NULL,
	"author" text DEFAULT 'You' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "zentra_settings" (
	"id" integer PRIMARY KEY DEFAULT 1 NOT NULL,
	"company_name" text DEFAULT 'Zentra' NOT NULL,
	"logo_data_url" text,
	"brand_color" text DEFAULT '#5B47E0' NOT NULL,
	"timezone" text DEFAULT 'Australia/Melbourne' NOT NULL,
	"locale" text DEFAULT 'en-AU' NOT NULL,
	"currency" text DEFAULT 'AUD' NOT NULL,
	"dial_code" text DEFAULT '61' NOT NULL,
	"email_enabled" boolean DEFAULT false NOT NULL,
	"smtp_host" text,
	"smtp_port" integer DEFAULT 587,
	"smtp_secure" boolean DEFAULT false NOT NULL,
	"smtp_user" text,
	"smtp_pass" text,
	"email_from_name" text,
	"email_from" text,
	"email_reply_to" text,
	"meta_enabled" boolean DEFAULT false NOT NULL,
	"meta_verify_token" text,
	"meta_app_secret" text,
	"meta_page_access_token" text,
	"meta_dataset_id" text,
	"meta_capi_token" text,
	"meta_api_version" text DEFAULT 'v21.0' NOT NULL,
	"meta_test_event_code" text,
	"google_enabled" boolean DEFAULT false NOT NULL,
	"google_webhook_key" text,
	"google_developer_token" text,
	"google_client_id" text,
	"google_client_secret" text,
	"google_refresh_token" text,
	"google_customer_id" text,
	"google_login_customer_id" text,
	"google_api_version" text DEFAULT 'v21' NOT NULL,
	"sync_rules" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "zentra_sync_events" (
	"id" text PRIMARY KEY NOT NULL,
	"contact_id" text NOT NULL,
	"platform" text NOT NULL,
	"stage" text NOT NULL,
	"event_name" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"payload" jsonb,
	"response" jsonb,
	"error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "zentra_team_members" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"email" text,
	"color" text DEFAULT '#64748B' NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "zentra_webhook_logs" (
	"id" text PRIMARY KEY NOT NULL,
	"platform" text NOT NULL,
	"status" text NOT NULL,
	"payload" jsonb NOT NULL,
	"error" text,
	"contact_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

DO $$ BEGIN
  ALTER TABLE "zentra_activities" ADD CONSTRAINT "zentra_activities_contact_id_zentra_contacts_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."zentra_contacts"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "zentra_contacts" ADD CONSTRAINT "zentra_contacts_owner_id_zentra_team_members_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."zentra_team_members"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "zentra_email_logs" ADD CONSTRAINT "zentra_email_logs_contact_id_zentra_contacts_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."zentra_contacts"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "zentra_notes" ADD CONSTRAINT "zentra_notes_contact_id_zentra_contacts_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."zentra_contacts"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "zentra_sync_events" ADD CONSTRAINT "zentra_sync_events_contact_id_zentra_contacts_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."zentra_contacts"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE INDEX IF NOT EXISTS "zentra_activities_contact_idx" ON "zentra_activities" USING btree ("contact_id","created_at");

CREATE INDEX IF NOT EXISTS "zentra_contacts_stage_idx" ON "zentra_contacts" USING btree ("stage");

CREATE INDEX IF NOT EXISTS "zentra_contacts_follow_idx" ON "zentra_contacts" USING btree ("next_follow_up");

CREATE INDEX IF NOT EXISTS "zentra_contacts_created_idx" ON "zentra_contacts" USING btree ("created_at");

CREATE INDEX IF NOT EXISTS "zentra_contacts_source_idx" ON "zentra_contacts" USING btree ("source");

CREATE INDEX IF NOT EXISTS "zentra_contacts_email_idx" ON "zentra_contacts" USING btree ("email");

CREATE INDEX IF NOT EXISTS "zentra_contacts_phone_idx" ON "zentra_contacts" USING btree ("phone");

CREATE INDEX IF NOT EXISTS "zentra_sync_status_idx" ON "zentra_sync_events" USING btree ("status");
