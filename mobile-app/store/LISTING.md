# Zentra: store listing

What App Store Connect and the Google Play Console ask for, ready to copy. The basics come from the earlier app's listing. Check the privacy answers with whoever is responsible for privacy before sending them.

## Basics

| Field | Value |
|---|---|
| App name | Zentra |
| Subtitle (Apple, 30 characters) | Leads, follow-ups and tasks |
| Short description (Google, 80 characters) | Track course enquiries, call leads, follow up on time and finish your tasks. |
| Category | Business |
| Price | Free |
| Privacy policy URL | https://holisticdigitalsolutions.com/Privacy/ |
| Support URL | https://holisticdigitalsolutions.com |
| Account deletion URL (Google) | https://zentra.holisticgroup.com.au/privacy#delete |
| Bundle ID and package | au.com.holisticgroup.zentra |
| Keywords (Apple, 100 characters) | crm,leads,enquiries,follow up,sales,tasks,calls,education,courses,pipeline,team,calendar |

## Description

Zentra keeps your team on top of every enquiry, from the first call to enrolment.

Your day at a glance
See today’s follow-ups, overdue calls, tasks due and new leads as soon as you open the app, with your meetings underneath.

Call, message and follow up
Open a lead to call, WhatsApp, text or email them. After the call, pick how it went, and Zentra moves the lead to the right stage and sets the next follow-up.

Leads and pipeline
Search and filter leads, change several at once, and move them through your stages on a board.

Tasks, planner and calendar
Sort tasks by due date or on a board, time your work and repeat regular jobs. Plan projects by week or month, and see everyone’s meetings in one calendar.

Team messages
Chat one to one or in groups, mention people and share files.

Reports
See leads, campaigns, forecasts, revenue and team activity in clear charts.

Made for teams
Switch between the companies you work with. Each company’s information stays separate. Works in light and dark mode, in your company’s colours.

Zentra is for teams that already use Zentra. Sign in with the email and password your administrator gave you.

## What’s new (2.0.0)

A new Zentra app with everything from the website: pipeline board, planner, team messages, reports and charts, documents and settings.

## Notes for the reviewers

Sign in with the reviewer account supplied. It belongs to a demo company with sample data only. Zentra is a business tool. Each company’s administrator creates the accounts, so there is no public sign-up, and nothing is sold in the app.

Reviewer sign-in: printed by `deploy/review-demo.sh` on the server. Enter it in App Store Connect and the Play Console only, never in this file.

## Privacy answers (App Privacy at Apple, Data safety at Google)

The earlier listing named only name, email and user content. This app also handles messages, files and attendance, so the answers grow:

| Data | Apple’s name for it | Google’s name for it |
|---|---|---|
| Account name and email | Name; Email Address | Name; Email address |
| Leads’ phone numbers and details | Phone Number; Other User Content | Phone number; Other user-generated content |
| Team messages, and email if a mailbox is connected | Emails or Text Messages | Other in-app messages; Emails |
| Attached files | Other User Content (and Photos, if people attach them) | Files and docs (and Photos) |
| Call records the company keeps | Other User Content | Other user-generated content |
| Sign-in and working time | Product Interaction | App interactions |

For every row: used for **app functionality** only, **linked** to the person, **not** used for tracking or ads.

- **Encrypted in transit:** yes. **Deletion on request:** yes.
- **Shared with others:** no. If a company connects ad accounts, email or cloud storage on the website, check whether that changes this answer.
- **Not collected:** location, contacts, health, browsing history, payment card details.

## Other Google Play questions

- **Target audience:** 18 and over. **Ads:** none.
- **App access:** restricted. Give the reviewer sign-in.
- **Content rating:** “Utility, Productivity, Communication or Other”. People can message others in their own company, so answer Yes where it asks whether users can communicate, and No to the rest.
- **Government, financial, health or news app:** no.
