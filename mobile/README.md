# Zentra phone app

One app for **iPhone and Android**, built once from this folder. It uses the same Zentra server and sign-ins as the website, so everything people do in the app shows up on the website straight away and the other way round.

- **Home**: your day at a glance (follow-ups due, overdue, tasks, new leads), quick buttons, today’s agenda, latest leads.
- **Leads**: search, quick views (open, follow up today, overdue, not called yet, new today), stage filters, one-tap call / WhatsApp / SMS / email, log a call with its outcome and next follow-up, notes, stage changes, add a lead.
- **Tasks**: open, completed or all, grouped by due date, tick done in one tap, task timer, status, priority, due date, people, pinned notes and notes (with the same note permissions as the website).
- **Calendar**: month view with dots, a day’s meetings, follow-ups and tasks, and checkboxes to choose what shows.
- **More**: notifications, to-do list, issues (including projects shared with you from Zentra or Taskboard), switching company, check for updates, sign out.

It follows the phone’s light or dark mode and uses each company’s brand colour. Tabs, headers, icons and haptics are the native ones on each phone.

## How changes reach both phones

The app is written once (React Native with Expo). There are two ways a change gets to people:

| Change | How it ships | Store review? |
|---|---|---|
| Screens, wording, colours, new features in this folder | Push to `main`. GitHub sends an over-the-air update and every installed app picks it up the next time it’s opened, on iPhone and Android together. | No |
| App name, icon, version number, a new native library | Run **Phone app → build-and-submit** from GitHub’s Actions tab. | Yes (usually a day or two) |

New server features (in the website code) work in the app as soon as the server is updated.

## One-time setup

You need three accounts. Only the first is free.

1. **Expo** (free): sign up at expo.dev. This builds the app in the cloud, so no Mac or Android Studio is needed.
2. **Apple Developer Program** ($99 a year), the same team the old iPhone app used. In App Store Connect, the app with bundle ID `com.holisticgroup.zentra` is reused, so existing users get this app as an update.
3. **Google Play Console** ($25 once): create an app called Zentra with package `com.holisticgroup.zentra`.

Then on a computer with Node.js 22 installed:

```bash
git clone https://github.com/Holisticcode/zentra && cd zentra/mobile
npm ci
npx eas-cli@latest login
npx eas-cli@latest init                # links this folder to your Expo account (adds the project ID to app.json)
npx eas-cli@latest update:configure    # turns on over-the-air updates (adds the update address to app.json)
npx eas-cli@latest credentials         # iOS: sign in with Apple, let Expo create the certificates
                                       # Android: let Expo create the upload key; add the Google Play service account key
git add app.json && git commit -m "Link the phone app to Expo" && git push
```

In `eas.json`, replace `REPLACE-WITH-APP-STORE-CONNECT-APP-ID` with the app’s Apple ID number (App Store Connect → the app → App Information → Apple ID).

Then in GitHub → the repository → Settings → Secrets and variables → Actions, add a secret **`EXPO_TOKEN`** (expo.dev → Account settings → Access tokens → Create).

### First store release

GitHub → Actions → **Phone app** → Run workflow → action **build-and-submit**, platform **all**. The builds take about 20 minutes each on Expo’s servers. They go to TestFlight (iPhone) and the Play Console internal testing track (Android). Test them, then publish from App Store Connect and the Play Console. Google asks for the very first Android upload to be done by hand in the Play Console; download the `.aab` from expo.dev → Builds for that one time.

### Try it before the stores

- **Android**: `npx eas-cli@latest build --profile preview --platform android`. Expo gives a link to an APK you can install directly on any Android phone.
- **iPhone**: TestFlight, from the first store build.
- **On your computer**: `npm start`, then press `w` to open it in a browser.

## Signing in

New here? **Create account** on the sign-in screen makes a person and a new, empty company on a free trial (30 days, 5 users; change with `SIGNUP_TRIAL_DAYS` and `SIGNUP_TRIAL_USERS` on the server, or turn it off with `SIGNUP_ENABLED=0`). **More → Delete account** deletes the person for good, and any company they are the only owner of.

People use the same email and password as the website. The app keeps a 90-day sign-in in the phone’s secure storage (Keychain on iPhone, Keystore on Android). Signing out, or a password change, ends it. A company only ever sees its own data, and switching company in the app works the same way as on the website.

The app talks to `https://zentra.holisticgroup.com.au` (set in `app.json` under `extra.server`). The sign-in screen has a “different Zentra address” link for testing against another server.

## Server

The app needs the Zentra server from the same commit or later: it adds app sign-in (a token instead of a browser cookie) and `/api/mobile/home`. Deploy the server before handing out the app.

## Replaces the old iPhone app

The `ios/` folder was a website-in-an-app shell for iPhone only. This app replaces it, with the same bundle ID, so it arrives as an update in the App Store. The old `ios/` folder and its workflow can be deleted once this app is live.

## Folder layout

```
src/app/            screens (Expo Router: each file is a screen)
  (tabs)/           the five tabs: Home, Leads, Tasks, Calendar, More
  lead/ task/ issues/ notifications, to-do, companies, login
src/ui/             shared look: theme (colours, light/dark), icons, buttons, cards, date pickers
src/lib/            server calls, sign-in, date formatting
```
