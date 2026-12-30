# Zentra — lead desk for course enquiries

Zentra captures leads from **Meta (Facebook/Instagram) lead ads** and **Google Ads lead forms**, gives your callers a fast place to work them, emails students automatically when they enrol or decline, and reports the final result back to Meta and Google so your campaigns learn which leads convert.

Logo files are in `public/` (`zentra-mark.svg`, `zentra-mark.png`, `zentra-logo.png`, `zentra-logo-white.png`).

Zentra is **multi-company (SaaS)**: one installation, one database, many companies. A platform admin issues each company a **licence** (plan, user limit, valid-until date); each company has its own owner/admins, team logins, branding, email settings, Meta/Google connections and leads — and can never see another company's data.

Built with **Next.js 15 (App Router) + PostgreSQL + Drizzle ORM + Tailwind CSS 4**.

## Who signs in where

| Who | Where | What they can do |
|---|---|---|
| **Platform admin** (you) | `/platform` | Licences: create, edit plan/users/validity, suspend, renew, delete, export a company's data, reset any company user's password, open a company's workspace as support (time-limited, logged). Backups, platform admins, own account. |
| **Company owner** | `/login` | Everything in their company, including other owners. |
| **Everyone else** | `/login` | The pages their role in that company allows (see Roles & permissions). |

**One sign-in, several companies.** A person has one email and password. If they belong to more than one company (for example an owner of two businesses, or a manager an admin has given access to a second company), they pick the company from the switcher at the top of the sidebar. Each company has its own employee record and role for them, and everything they see — leads, employees, messages, files, reports — is the open company's only. Admins give access under Config → Employees → *Company access*, and only to companies they manage themselves. The platform admin can also add an existing person as owner of another licence; they keep their password.

A licence's user limit counts people with sign-in switched on. Lead owners without sign-in (e.g. "Digital Team") are free. When a licence is suspended or past its valid-until date, its people can't sign in, but Meta and Google leads keep arriving so nothing is lost when it's renewed.

## How companies are kept apart

1. **Database row-level security.** Every company table has a `tenant_id` and a PostgreSQL policy. The app reads and writes company data through a separate **restricted database login** (`zentra_app`), inside a transaction that sets the signed-in company. PostgreSQL itself then only returns or accepts that company's rows — even a query with no filter at all. With no company set, it sees nothing.
2. **Links can't cross companies.** Notes, calls, emails and owners point at contacts/team members through composite keys `(tenant_id, id)`, so a row in one company can't reference another company's records.
3. **Fail-closed code.** The app's database handle has no connection of its own; used outside a company (or platform) context it throws rather than running.
4. **Platform tables are off-limits.** The restricted login has no access to licences, platform admins or the audit log.
5. **Per-company webhook URLs** with a secret token, so Meta/Google leads land only in their own company.
6. **Passwords** are hashed (scrypt) and never shown or sent to the browser; new ones are shown once. Changing or resetting a password, switching off sign-in, removing someone's company access, or suspending a licence signs those sessions out.
7. **Sign-ins are platform data.** Emails and passwords live in `zentra_users`, which the restricted login can't read. A session names the person and one company; every request re-checks that the person still has sign-in in that company. Switching company re-issues the session for the new company only after checking membership and licence. An admin can reset a shared person's password only if they own every company that person belongs to.

- **Self-made accounts.** "Create account" in the phone app makes a company on a free trial (`SIGNUP_ENABLED`, `SIGNUP_TRIAL_DAYS`, `SIGNUP_TRIAL_USERS`, `SIGNUP_DAILY_MAX`). Its emails aren't confirmed, so those sign-ins can't be added to other companies or reach Taskboard projects until a platform admin changes that licence's plan, users or end date.

`src/db/migrations/0002_multitenant.sql` has the policies; `npm run db:migrate` refuses to finish if any company table is missing them.

## Modules

| Module | What it does |
|---|---|
| **Dashboard** | Leads / revenue / pipeline / enrolled this month, lead-target gauge and revenue-vs-target for the year, last 3 months, leads by source, top performers — plus the calling dashboard below. |
| **Insights** | Month-end projection, speed to first call, calls per enrolment, where leads are now, lead quality by source, lost-reason trend, arrival heatmap, stale leads. |
| **Forecasts** | HODs set monthly forecasts (leads, enrolments, revenue, calls) for the company, each department and each person; shows achieved, % met, exceeded/short by. Manual payments until the revenue integration is connected. |
| **Campaigns** | Every campaign with ad set / ad drill-down: leads, contacted, interested, enrolled, enrol rate, lost, revenue, ad spend, cost per lead and per enrolment. |
| **Calls** | All calls (logged in Zentra or sent by a dialler/AI calling agent via the API), per agent and per day, recordings and summaries. |
| **Email** | Each person connects their own mailbox (Gmail, Microsoft 365, Zoho, Hostinger or any IMAP/SMTP). Inbox, Sent, threads, reply; emails with a lead appear on the lead and its timeline. Synced every 3 minutes; passwords encrypted with `ENCRYPTION_KEY`. |
| **Documents** | Files stored on the server (per company, 10 MB each) and attached to leads; optional company Google Drive (browse, upload). |
| **Tasks** | Projects, assignees, status, priority, dates; Board, List, Calendar, Gantt and Table views; comments. The timer starts when an assignee opens their task and stops when they close it (or pause, or 30 minutes after they go offline). |
| **To-do list** | Each person's list: quick add with person, date, remarks and Critical; everything assigned to them in Tasks shows up too. Search, filters (status, source, priority, due), sortable columns, inline remarks, a reminder bell on every row, and a calendar view. Managers with "Everyone's lists" can pick anyone. |
| **Planner** | Per-project content/work plan by day, week or month: posts, reels, stories, meetings, tasks and notes, drag to move, day notes, day files and reminders. Each day has a **Manager** and a **Client** approval. *Share planner* makes a private link for the client (read-only; can approve days if allowed) — it shows only that project, never staff names, and can be stopped any time. |
| **Reports** | Attendance (signed in/out, worked, away, task time per day), Tasks (assigned, completed, overdue, average time taken, on-time %), Leads (by source, campaign, owner, stage), Calls and Follow-ups — for today, this week, last 7 days, this or last month or any range, for everyone or one employee; download as CSV. "Their own" shows only the person's own figures. |
| **Calendar** | Day/week/month view (click any date or day header to open it, or jump to a date) of meetings, calls, reminders, lead follow-ups and task due dates; invite colleagues, link a lead; reminders arrive in the bell and as desktop alerts. |
| **Messages** | **General** for everyone in the company, an **Online** list (active now / away), **Groups** (only members can see them) and **direct messages** with every employee, with presence dots. Type @ to mention someone (they get a notification), use the paperclip to share a file (only that conversation's members can download it), and see sent/seen ticks. Messages never cross companies. |
| **Team dashboard** | Every employee (everyone with Team dashboard access sees all of them). Pick one person in *Employee* to see their card, week attendance and all open tasks. Each person's online / away / offline status, signed in and out, worked and away time this week, the task they're timing, open/overdue/closed tasks and their planner. Weekly attendance table. Late sign-ins against their shift. |
| **Config** | Company branding, backups (download or automatic OneDrive), companies (create and open your other companies), employees (designation, department, shift, manager, role, sign-in), roles & permissions, master data (departments, designations, shifts, lead sources, courses, task types), automatic stage emails, Meta & Google, API keys, import & export (Excel/CSV), lead import. |

### Roles & permissions
Permissions go down to page level: every page in the sidebar and every Config page has its own setting per role (hidden, own records / view, or all / manage). Pages that show leads (Pipeline, Follow-ups, Lead import) switch on Leads access with them. "Own leads" and "own calls" are enforced by PostgreSQL itself (restrictive row-level policies in `0004_scopes.sql`), so every list, export and dashboard follows them. A role belongs to one company; the same person can be an Admin in one company and a Member in another. Default roles: **Admin** (everything), **Manager** (everything except Config), **Member** (dashboard, leads, pipeline, follow-ups, own tasks/calendar/calls, messages, email, view documents). Owners always have everything.

### Integration API
Create a key under Config → API & integrations, then send it as `x-api-key`:
- `POST /api/v1/calls` — a call from your phone system or AI calling agent (matched to the lead by phone, the agent by email; `externalId` makes it idempotent)
- `POST /api/v1/revenue` — a payment (matched by email or phone; `reference` makes it idempotent)
- `POST /api/v1/leads` — a lead from a website form
- `GET /api/v1/contacts?phone=` — look up a lead

### Google Drive (optional)
Create one OAuth client in Google Cloud (Web application) with redirect URI `https://YOUR-DOMAIN/api/drive/callback`, enable the Drive API, and add `GOOGLE_OAUTH_CLIENT_ID` and `GOOGLE_OAUTH_CLIENT_SECRET` to `/opt/zentra/zentra.env`, then `systemctl restart zentra`. Each company's admin then clicks **Connect Google Drive** under Documents. Until Google verifies the app, add the Google accounts that will connect as test users on the OAuth consent screen.


## Tasks: order, repeating tasks and notes

- Every task view lists the **earliest date first** (due date, or start date if there's no due date); tasks without a date come last.
- **Repeat this task** (on a new task, or in a task's Details tab): every N days, weekdays, weeks or months, optionally until a date. When a repeating task is marked done or closed, the next one is created for the same people, with the pinned notes copied and its dates moved forward. Monthly repeats keep the day where they can (31 Jan → 28 Feb).
- **Anyone with Tasks access can create tasks and assign them to anyone** in the company. "Own tasks" only limits what they *see*: tasks they're on or created.
- **Assignees** is a dropdown with a search box and checkboxes: tick as many people as you like.
- **Time taken** (hourglass) runs from the moment a task is assigned until it's marked done or closed, and carries on if it's reopened. It's separate from each person's work clock below.
- **Clone** (hover a card, the copy icon in the list, or the task footer) duplicates a task — notes, people, project, priority and dates — as a new To do.
- **The clock**: opening a task you're on starts your clock, unless it's already running on another task (then the task offers *Switch to this task*; just looking never stops it). Your running clock shows in the top bar on every page with a pause button. A clock left running by someone who has had Zentra closed for 30 minutes stops at the time they were last seen.
- **Files on tasks**: attach files on the New task form or in the task's *Notes & files* tab (up to 10 at a time, 10 MB each; *Add another file* any time). Only people who can see the task can download them; whoever attached a file, or a manager, can remove it. Task files don't appear in the Documents library and are deleted with the task.
- **Notes** open first in every task. *Pinned notes* (the brief) sit at the top in yellow; below, anyone on the task adds dated notes, newest first, and everyone on it is notified. Board cards show the latest note, and the list and table show how many notes a task has.
- **Who can do what with notes** (Roles → *Task notes*): everyone with Tasks adds notes and edits their own. Owners, and roles with Task notes at full, also pin notes (the pin icon on a note), write and edit pinned notes, delete notes, and still see a task's notes after it's been done or closed for 24 hours. Everyone else stops seeing a finished task's notes 24 hours after it was completed. New companies give this to the Admin role only.
- **Filters**: *Show* Open (default), Completed or All, and a date range (From/To, or quick ranges like This week) that applies to the board, list, calendar, Gantt and table. Filters are kept in the address, so a reload or shared link keeps them.
- **Completed tasks** show in a dark slate colour with a tick in both calendars, so they never look like open work. On the Calendar page each colour in the legend is a checkbox: untick Meetings, Calls, Follow-ups, Reminders, Task due or Task completed to hide them (remembered in your browser).

## Projects and Issues

- **Projects** (sidebar): name, code (PRJ-001… made for you), client, owner, start and end dates, status, priority, team and description, with each project's open tasks and open issues. Anyone with Projects creates their own; the owner or a manager edits or deletes one (its tasks stay, without a project).
- **Issues** (sidebar): pick a project; status cards (click one to filter) and an Overdue count; a spreadsheet-style table you type straight into: description, owner remarks, end date, team remarks, status, assigned to; a *New* row at the top. The speech-bubble opens an issue's history and comments.
- **Statuses** are per company and editable (Issues at full access → *Statuses*): Not started, Started, In progress, Under testing, Under UAT, Resolved, Completed, Sign off to begin with. *Completed* statuses count as done. *Owner only* statuses can be set only by the project's owner, a company owner, or whoever raised the issue — never by someone the project is shared with.
- **Sharing** (the share button on Issues, for the project's owner): enter an email that signs in to Zentra (any company) or Taskboard. They get a notification and a request at the top of their Issues page; once they accept, that one project appears under *Shared with you*. They can raise issues, move them along up to Resolved, add team remarks and comments — not edit the owner's description or remarks, assign, delete, or mark Completed. The owner confirms with Completed or Sign off. Stopping sharing ends their access at once. Nothing else of the company is visible to them.
- **Taskboard link** (optional): set the same `ISSUES_LINK_KEY` in both apps, and `TASKBOARD_URL` here (see the env table). Zentra and Taskboard then share project issues both ways. Neither app copies the other's data: the owner's app keeps the issues, and calls are signed and expire after 5 minutes.

## Phone app (iPhone and Android)

`mobile/` is the Zentra app for both phones, built from one codebase with Expo. It signs in with the same accounts and talks to this server: app sign-ins get a 90-day token kept in the phone's secure storage (`Authorization: Bearer`), and `/api/mobile/home` gives the Home tab its numbers in one call. Every other screen uses the same API routes as the website, so permissions and company separation are identical.

Pushing changes under `mobile/` to `main` sends them to every installed app as an over-the-air update (GitHub workflow **Phone app**). Store builds and the one-time Apple / Google / Expo setup are in `mobile/README.md`. It replaces the iPhone-only website shell in `ios/`.

## Companies and backups

- **Employees in several companies**: when you add or edit an employee with sign-in on, *Companies they can open* lists your other companies as checkboxes, each with the role they get there. They sign in once and switch companies from the company menu; each company's admin can change their role there later. A company's name can be changed in Config → Company (or by the platform admin), and it updates everywhere.
- **Config → Companies** (owners only): every company you own, *Open* to switch, and *Create a company* (name and country). The new company is empty, gets the same plan, user limit and licence end date as the one you're in, and you sign in to it with the same email and password. It also appears in the company dropdown at the top of the sidebar. Companies never share leads, employees, messages, files, settings or backups.
- **Config → Backups**: *Download backup* gives a .zip of this company only (every record as JSON, a leads spreadsheet, uploaded files up to 250 MB, a README). Passwords and access keys are never included.
- **Automatic OneDrive backups**: *Connect OneDrive*, then choose Monthly / Weekly / Daily, how many to keep (older ones are deleted from OneDrive) and the folder name. Backups run after 2 am server time; a failed one is retried 6 hours later and the last result shows on the page.

### OneDrive setup (once per server)
1. Sign in to https://portal.azure.com with any Microsoft account → **App registrations** → **New registration**.
2. Name `Zentra backups`; *Supported account types*: **Accounts in any organizational directory and personal Microsoft accounts**; Redirect URI: platform **Web**, `https://YOUR-DOMAIN/api/backups/onedrive/callback`. Register.
3. Copy the **Application (client) ID**. Then **Certificates & secrets** → **New client secret** (24 months) → copy the **Value**.
4. **API permissions** → Add → Microsoft Graph → Delegated: `Files.ReadWrite`, `offline_access`, `User.Read` (and `openid`, `email`).
5. On the server add to `/opt/zentra/zentra.env`:
   ```
   MS_OAUTH_CLIENT_ID=the-client-id
   MS_OAUTH_CLIENT_SECRET=the-secret-value
   ```
   then `systemctl restart zentra`. Each company now clicks **Connect OneDrive** under Config → Backups. The secret expires after the period you chose; make a new one and update the env file before then.

## Uploading leads (Bigin, Zoho, Meta, CSV or Excel)

Config → **Upload leads** (or **Upload leads** on the Leads page). Drop the file, check the matches, press **Check file** to see exactly what will happen (nothing is saved), then **Import**.

- **Bigin exports are recognised** and every column is matched for you. Columns Zentra has no field for (Intake, Payment Plan, Preferred Contact, a second phone…) are kept on each lead under *Other details*.
- **Dates**: whether the file is day-first or month-first is worked out from the dates themselves (Bigin exports are month-first, e.g. 12/14/2026). You can change it; Check flags any date that doesn't fit.
- **Mobiles** are stored in international form (+61…) using the company's country. Numbers Excel has turned into `6.28137E+12` have lost their digits; those leads are imported without a mobile and listed so you can fix them.
- **Upload the same export again any time.** Leads are recognised by record ID (Bigin's Contact Id), then Meta lead ID, email or mobile. Changed leads are updated, unchanged ones are left alone, and an empty cell never wipes a saved value. Each update is noted in the lead's history.
- **Owners** in the file are matched to employees by name, or added as employees without sign-in.
- Uploads go into the company you have open, and only that company.

## What each company gets

| Area | What it does |
|---|---|
| **Dashboard** | Call queue (due today / overdue / not called), headline numbers, leads by stage, why leads aren't enrolling, leads per day by source, team table. Every number and bar is clickable and opens the matching contacts. Range: 7 / 30 / 90 days / all time. |
| **Pipeline** | Kanban by stage with drag-and-drop. Dropping on *Enrolled* or *Not interested* asks first, because it sends email and reports back to ads. |
| **Contacts** | Bigin-style table (name, mobile, created, stage, next follow-up, outcome, recent contact, owner, email, calls) with saved views, filters, sorting, bulk stage/owner change, CSV export. |
| **Contact pop-up** | Opens over any page (`?contact=<id>`). Stage track, Log call pad (bumps call attempts, stamps recent contact, moves stage, sets follow-up), inline-editable fields, notes, timeline, emails sent, ad-sync status with retry. |
| **Follow-ups** | Overdue → today → not called yet → coming up, with one-click "Tomorrow". |
| **Settings** (owners/admins) | Company name, logo, brand colour (live), time zone. Team & sign-in: logins, roles (owner/admin/member), new passwords, round-robin assignment. SMTP + stage email templates with live preview. Meta & Google setup. Stage → conversion-event rules. CSV import with automatic column matching for Bigin exports. Delivery log. |

### Lead fields
Stage, outcome reason, next follow-up, recent contact time, stage updated, call attempts, enquiry source, source, course, when to start, best time to call, campus, location, tags, description, email opt-out, ad campaign / ad set / ad name / lead form, Meta lead ID, Google lead ID, GCLID, plus any extra form answers (stored automatically).

### Stage emails
Each template in **Settings → Emails** is tied to a stage. Moving a lead into that stage sends it — seeded with **Enrolled → Enrolment confirmation** and **Not interested → Thank you**. Replace the text with your real template; placeholders: `{{first_name}}`, `{{full_name}}`, `{{course}}`, `{{company_name}}`, `{{owner_name}}`, `{{email}}`, `{{phone}}`. Until SMTP is switched on, emails are saved on the lead as "not sent" so nothing is lost.

### Reporting back to ad platforms
**Settings → Meta & Google → What gets reported back** maps stages to events. When a lead reaches a mapped stage:
- **Meta** — sends a Conversions API event (`action_source: system_generated`) with the Meta lead ID and hashed email/phone, for Conversion Leads optimisation.
- **Google Ads** — uploads an offline click conversion with the GCLID (and hashed email for enhanced conversions for leads).

Every attempt is logged on the lead and in **Delivery log**, with a Retry button.

## Run it locally

```bash
# 1. Postgres with the two logins (or your own server: see .env.example)
docker compose up -d

# 2. Install and configure
npm install
cp .env.example .env

# 3. Create tables, your platform admin and a demo company (148 sample leads)
npm run db:migrate
npx tsx src/db/bootstrap.ts --admin-email you@example.com --demo   # prints the passwords

# 4. Start
npm run dev                  # http://localhost:3000/platform  and  /login
```

Database changes live in `src/db/migrations/*.sql`; `npm run db:migrate` applies new ones (each once) and re-checks the isolation policies.

### Environment

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | Owner login — migrations, platform console, sign-in lookups |
| `APP_DATABASE_URL` | Restricted login for company data (row-level security applies). Must differ from `DATABASE_URL` |
| `SESSION_SECRET` | Long random string used to sign session cookies |
| `APP_URL` | Public URL, used for webhook addresses and email logos |
| `BACKUP_DIR` | Backup folder listed in the platform console (default `/opt/zentra/backups`) |
| `FILES_DIR` | Where uploaded documents are stored (default `/opt/zentra/files`) |
| `ENCRYPTION_KEY` | Encrypts saved mailbox and Drive credentials. Set once; changing it makes them unreadable |
| `GOOGLE_OAUTH_CLIENT_ID` / `_SECRET` | Optional, for Google Drive |
| `MS_OAUTH_CLIENT_ID` / `_SECRET` | Optional, for automatic OneDrive backups |
| `ISSUES_LINK_KEY` | Optional. A random 64-character key, the same in Zentra and Taskboard, to share project issues between them |
| `TASKBOARD_URL` | Optional. Where Zentra reaches Taskboard, e.g. `http://127.0.0.1:8096` on the same server |
| `MAX_COMPANIES_PER_OWNER` | How many companies one owner can create from Config (default 10) |
| `APP_TIMEZONE` | Business time zone for "today", "this week", follow-ups due (default `Australia/Melbourne`) |

## Deploying to a VPS (Hostinger or any Ubuntu/Debian server)

The app installs into **one folder, `/opt/zentra`**, and is safe to add to a server that already runs other apps.

```
/opt/zentra/
  app/          the code
  runtime/      its own Node.js 22 (the server's Node, if any, is not changed)
  pgdata/       its own PostgreSQL database files (separate cluster, own port)
  backups/      automatic database backups taken before every update
  zentra.env    secrets: database passwords, session key
```

Outside that folder it only **adds**: a system user `zentra`, the service `zentra.service`, one web-server site file (`zentra.conf` for nginx or Apache), and the database service `postgresql@<ver>-zentra`. It picks free ports (app from 3100, database from 5440), refuses a domain another site already uses, and removes its own site file again if the web server rejects it. **Servers that already run Docker apps behind Caddy** (a Caddy container owning ports 80/443): Zentra still runs from `/opt/zentra`, listens only on the Docker network address Caddy uses, and the installer appends one marked block (`# BEGIN zentra` … `# END zentra`) to Caddy's Caddyfile — or drops a file into an imported sites folder if there is one. It validates Caddy's config before and after, reloads gracefully, restores the original on any error, and Caddy issues the HTTPS certificate. `uninstall.sh` removes exactly that block. If port 80 is owned by something else (Traefik, a control panel), it stops without changing anything.

From a Mac (Terminal):
```bash
scp ~/Downloads/zentra.zip root@YOUR_VPS_IP:/root/
ssh root@YOUR_VPS_IP
apt-get install -y unzip && unzip -o zentra.zip && cd zentra
bash deploy/install.sh --check leads.yourdomain.com you@yourdomain.com   # shows the plan, changes nothing
bash deploy/install.sh leads.yourdomain.com you@yourdomain.com           # installs (add --demo for a sample company)
```
The email becomes your **platform admin** sign-in; the installer prints its one-time password. Then open `https://leads.yourdomain.com/platform`, create a licence for each company, and send each owner the sign-in details shown.

| Task | Command (as root) |
|---|---|
| New version | unzip it, then `bash deploy/update.sh` (backs up first, keeps data and settings) |
| First update from the single-company version | `bash deploy/update.sh you@email.com` — your existing data becomes licence #1; prints your platform sign-in and an owner sign-in for that company |
| Logs | `journalctl -u zentra -f` |
| Restart | `systemctl restart zentra` |
| Forgot a password | platform admins: another admin resets it under Platform admins. Company users: their admin, or you from the licence page |
| Remove completely | `bash /opt/zentra/app/deploy/uninstall.sh` (saves a final backup to `/root`) |

Point an A record for your subdomain at the server first. If DNS isn't ready, the app still installs on http and the script prints the one `certbot` command to add HTTPS later.

## Connecting Meta

1. Create a Meta app (Business type), add **Webhooks** and subscribe the *Page* object to `leadgen`.
2. Callback URL: the company's own address from **Settings → Meta & Google** (`https://YOUR-DOMAIN/api/webhooks/meta/<company token>`). Verify token: generate one in Settings and paste the same value.
3. Paste the **App secret** (verifies webhook signatures) and a long-lived **Page access token** with `leads_retrieval`, `pages_manage_metadata`, `pages_show_list`.
4. For results back: in Events Manager create a **CRM dataset**, generate a Conversions API token, and paste the dataset ID + token. Name the Meta events to match your CRM stages (defaults: `Qualified`, `Enrolled`, `Disqualified`).
5. Press **Create a test Meta lead**, or use Meta's Lead Ads Testing Tool.

## Connecting Google Ads

1. In each lead form asset → **Lead delivery → Webhook integration**, paste the company's own address from Settings (`https://YOUR-DOMAIN/api/webhooks/google/<company token>`) and the key from Settings, then **Send test data**.
2. For results back you need: Google Ads **developer token**, an OAuth **client ID/secret**, a **refresh token** (scope `https://www.googleapis.com/auth/adwords`) and the **customer ID** (plus manager ID if you sign in through an MCC).
3. Create a conversion action of type **Import → CRM / Track conversions from clicks** and paste its numeric ID against the *Enrolled* stage.

> The Google Ads API version is a setting (default `v21`) because Google retires versions roughly yearly — bump it in Settings when needed.

## Migrating from Bigin

1. Bigin → Contacts → ⋯ → **Export** (CSV).
2. Zentra → Settings → **Import**, drop the file. Columns such as *Contact Name, Mobile, Lead Stage, Outcome Reason, Next Follow-up, Recent Contact Time, Call Attempts, Contact Owner, Social Lead ID, Ad Name* are matched automatically; owners are created as team members.
3. Imported leads don't trigger emails or ad updates.

## Project layout

```
src/
  db/migrations/*.sql     database structure, including company isolation (row-level security)
  db/migrate.ts           applies migrations, grants the restricted login, checks every company table is protected
  db/index.ts             withTenant / asSystem — the only ways to reach the database
  db/bootstrap.ts         first platform admin, owner logins after upgrade, demo company
  db/schema.ts            tables, all prefixed zentra_ (for queries and types)
  lib/auth.ts             sessions, tenantPage/tenantApi/platformApi wrappers, page-level API gates
  lib/identity.ts         sign-ins shared across companies (zentra_users): link, create, reset rules
  lib/access.ts           giving a person access to another company the admin also manages
  lib/permissions.ts      every page and its levels, default roles
  lib/provision.ts        new licence: company defaults, email templates, owner login
  app/platform/*          platform console (Licences, Backups, Platform admins, My account)
  lib/workflow.ts         updateContact / logCall — every change goes through here (activity, emails, sync)
  lib/ingest.ts           new-lead intake, de-duplication, round-robin owner
  lib/email.ts            template rendering + SMTP send
  lib/sync.ts             Meta Conversions API + Google Ads offline conversions
  app/api/webhooks/*      Meta + Google inbound webhooks
  app/(app)/*             Dashboard, Pipeline, Contacts, Follow-ups, Settings
  components/ContactDrawer.tsx   the contact pop-up
```

## Production notes

- Serve over HTTPS (both ad platforms require HTTPS webhooks); keep `SESSION_SECRET` long and private.
- Each company's ad-platform and SMTP credentials are in its own `settings` row, behind row-level security; only owners/admins can see them (masked).
- Time zone for "today"/"this week" is server-wide (`APP_TIMEZONE`); each company's own time zone is used for showing dates.
- Failed or "waiting" syncs can be retried from the lead or the Delivery log.
