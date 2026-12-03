# Zentra for iPhone and iPad

A native iOS app (Swift, UIKit) that shows the live Zentra website inside native screens:

- A native tab bar with Home, Leads, Follow-ups, Tasks and More. Follow-ups shows a badge with the number of follow-ups due. Tapping the current tab again scrolls back to the top.
- **More** is a native list of every other page (Dashboard, Pipeline, Calls, Messages, Calendar, Reports, Config and so on), plus Sign out.
- Native navigation bars, swipe-back, pull-to-refresh and a progress bar. The launch screen uses your logo, and the app supports dark mode.
- **Offline:** pages and lists you have opened before still open without a connection (read-only), and an orange strip shows that you're offline. Saving changes needs a connection.
- Phone numbers, email, SMS and WhatsApp links open the native apps, so callers can ring a lead with one tap.
- Exports, backups and documents open the iOS share sheet (save to Files, AirDrop, mail).
- Links to other websites open in an in-app Safari sheet.

**Website changes reach the app automatically.** The screens are your website, so deploying the website updates iOS straight away. You only need a new App Store build when files in `ios/` change.

## One-time setup

1. **Apple Developer Program** ($99/year) at developer.apple.com, as an organisation (needs a D-U-N-S number) or an individual.
2. **App Store Connect → Apps → +**: create the app with bundle ID `com.holisticgroup.zentra` (or your own; see below).
3. **App Store Connect → Users and Access → Integrations → App Store Connect API**: create a key with the *Admin* role. Download the `.p8` file (you can only download it once), and note the Key ID and Issuer ID.
4. **GitHub → this repo → Settings → Secrets and variables → Actions**:
   - Variable `ZENTRA_URL`: your live address, e.g. `https://leads.yourdomain.com`
   - Variable `IOS_BUNDLE_ID` (optional): if you used a different bundle ID
   - Secret `APPLE_TEAM_ID`: Team ID from developer.apple.com → Membership
   - Secrets `ASC_KEY_ID`, `ASC_ISSUER_ID`, and `ASC_KEY_P8` (the full text of the .p8 file)
5. **Actions → iOS app → Run workflow.** About 15 minutes later the build appears in App Store Connect → TestFlight.
6. Test it on your phones with TestFlight, fill in the App Store listing (screenshots, description, privacy answers), and submit for review.

**For Apple's reviewer**, add a demo sign-in in App Store Connect → App Review Information. Make a demo company with `npx tsx src/db/bootstrap.ts --demo` or from /platform. Apple rejects apps it can't sign in to.

## Building on a Mac (optional)

```bash
brew install xcodegen
python3 -m pip install pillow
python3 ios/scripts/make_assets.py      # icon + launch screen from public/zentra-mark.png
# set ZENTRA_URL / ZENTRA_HOST in ios/project.yml to your live address
cd ios && xcodegen generate && open Zentra.xcodeproj
```

The app icon is generated from `public/zentra-mark.png`. To use a designed icon, add `ios/branding/AppIcon-1024.png` (1024×1024, no transparency).

## How offline works

`public/sw.js` is a service worker on the website. Online, every request goes to the server first, so content is always current. Each page or list you open is also saved on the device and shown when the connection drops.

Saved copies are deleted on sign-out, on the sign-in page and on a company switch, so the next person on a shared phone can't see them. Sign-in, presence, webhooks, the public API, the platform console and client share links are never saved. The installed web app (Safari → Share → Add to Home Screen) and the Android app use the same offline support.
