# Zentra: store listing

Everything App Store Connect and the Google Play Console ask for, ready to copy.

## Basics (both stores)

| Field | Value |
|---|---|
| App name | Zentra |
| Subtitle (Apple, 30 chars) | Leads, follow-ups and tasks |
| Short description (Google, 80 chars) | Track course enquiries, call leads, follow up on time and finish your tasks. |
| Category | Business (Google: Business) |
| Price | Free |
| Privacy policy URL | https://holisticdigitalsolutions.com/Privacy/ (add the Zentra section from `privacy-zentra-section.md` first) |
| Support URL | https://holisticdigitalsolutions.com |
| Account deletion URL (Google) | https://zentra.holisticgroup.com.au/privacy#delete |
| Bundle ID / package | com.holisticgroup.zentra |
| Age rating | 4+ (Apple) / Everyone (Google): no objectionable content |
| Keywords (Apple, 100 chars) | crm,leads,enquiries,follow up,sales,tasks,calls,education,courses,pipeline,team,calendar |

## Description (both stores)

Zentra keeps your team on top of every enquiry, from the first call to enrolment.

Your day at a glance
See today’s follow-ups, overdue calls, tasks due and new leads the moment you open the app, with your meetings and follow-ups for the day underneath.

Call, message and follow up in one tap
Open a lead to call, WhatsApp, text or email them straight away. After the call, pick how it went and Zentra moves the lead to the right stage and sets the next follow-up for you. Add notes so the whole team knows where things stand.

Find any lead fast
Search by name, phone or email, or jump to the leads to follow up today, the overdue ones, and the ones nobody has called yet.

Tasks that get done
See your tasks grouped by when they’re due, tick them off with a tap, time your work, and keep the notes and instructions for each task in one place.

Calendar, to-dos and issues
A month view of meetings, follow-ups and task due dates, a quick personal to-do list, and project issues, including ones shared with you by other teams.

Made for teams
Switch between the companies you work with. Each company’s information stays completely separate. Works in light and dark mode, in your company’s colours.

Create an account in the app to set up your own company, or sign in with the email and password your administrator gave you.

## What’s new (1.1.0)

Create a Zentra account in the app, and delete your account from the More tab whenever you want.

## App Review notes (Apple)

Sign in with the reviewer account below. It belongs to a demo company that holds sample data only. Zentra is a business tool.

- **Create account:** sign-in screen → Create account. Makes a new, empty company and signs you in.
- **Delete account:** More tab → Delete account → enter the password → check what is deleted → Delete my account. It is deleted straight away. Please create a new account to test this, so the reviewer account stays usable.

Reviewer sign-in: the email and password printed by `bash deploy/review-demo.sh` on the server.

## App Privacy (Apple) and Data safety (Google)

Answer the questionnaires like this:

- **Data collected:** Name, Email address (Contact info), and User content (customer/lead records, notes). Used for **App functionality** only.
- **Linked to the user:** Yes (the account).
- **Used for tracking:** No. **Shared with third parties:** No. **Ads:** No.
- **Encrypted in transit:** Yes. **Users can request deletion:** Yes (see the account deletion URL).
- **Location, contacts, photos, health, financial, browsing, device IDs:** Not collected.

## Google Play content questions

- **Target audience:** 18 and over. **Appeals to children:** No.
- **Ads:** No ads.
- **App access:** Restricted. Give Google the same reviewer sign-in as Apple.
- **Content rating questionnaire:** category "Utility, Productivity, Communication or Other"; answer No to every content question.
- **Government / financial / health / news app:** No.
