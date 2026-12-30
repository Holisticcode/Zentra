-- Companies created from "Create account" in the phone app. Nobody has confirmed that the email addresses
-- in them belong to the people using them, so Zentra doesn't link those sign-ins to other companies
-- until a platform admin has changed the licence's plan, users or end date (see lib/identity emailVouched).
ALTER TABLE zentra_tenants ADD COLUMN self_signup boolean NOT NULL DEFAULT false;
CREATE INDEX zentra_tenants_self_signup_idx ON zentra_tenants (created_at) WHERE self_signup;
