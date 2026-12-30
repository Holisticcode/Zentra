import type { Metadata } from "next";
import { ZentraLogo } from "@/components/ZentraMark";

// Public page for the App Store and Google Play: privacy policy, support and account deletion.
export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Zentra: privacy and support" };

export default function Privacy() {
  const email = process.env.SUPPORT_EMAIL?.trim();
  const contact = email
    ? <a className="font-medium text-brand underline" href={`mailto:${email}`}>{email}</a>
    : <>the person who manages Zentra at your organisation</>;
  const h2 = "mt-8 mb-2 text-lg font-semibold tracking-tight";
  return (
    <main className="mx-auto max-w-2xl px-4 py-10 text-[15px] leading-relaxed text-ink">
      <ZentraLogo size={36} className="mb-6" />
      <h1 className="text-2xl font-semibold tracking-tight">Privacy and support</h1>
      <p className="mt-1 text-sm text-ink-3">Applies to the Zentra website and the Zentra apps for iPhone and Android. Last updated 30 December 2026.</p>

      <p className="mt-6">Zentra is a lead and task tracker used by businesses to manage enquiries from people interested in their courses and services. Each business (a “company” in Zentra) controls the information it puts in, and people sign in with an account their company created for them, or one they make in the phone app for a new company of their own.</p>

      <h2 className={h2}>What Zentra stores</h2>
      <ul className="list-disc space-y-1 pl-5">
        <li><b>Your account:</b> your name, email address, a securely hashed password, your role, and when you signed in.</li>
        <li><b>Work your company records:</b> leads and their contact details, notes, calls, follow-ups, tasks, calendar entries, projects and issues, entered by your team or received from your company’s connected forms and ad accounts.</li>
        <li><b>Basic technical logs:</b> needed to keep the service secure and working, such as errors and sign-in attempts.</li>
      </ul>

      <h2 className={h2}>What Zentra does not do</h2>
      <ul className="list-disc space-y-1 pl-5">
        <li>No advertising, no selling or renting of data, and no tracking across other apps or websites.</li>
        <li>The phone apps don’t access your contacts, photos, location, camera or microphone. Tapping Call, SMS, WhatsApp or Email hands the number or address to that app on your phone.</li>
        <li>One company can never see another company’s information.</li>
      </ul>

      <h2 className={h2}>How it is used and kept</h2>
      <p>Information is used only to provide Zentra to your company: showing your leads and tasks, sending you notifications inside Zentra, and producing your company’s reports. It is stored on servers run for Zentra, sent over encrypted connections (HTTPS), and kept while your company uses Zentra. Your company’s administrators decide what is kept and can delete leads and records. The phone apps keep your sign-in in the phone’s secure storage (Keychain or Keystore) for up to 90 days, until you sign out.</p>

      <h2 className={h2} id="delete">Deleting your account or data</h2>
      <p>In the Zentra app for iPhone or Android, open <b>More → Delete account</b>, enter your password and confirm. Your account is deleted straight away: your sign-in, your profile, and your personal to-dos, calendar and mailbox connections.</p>
      <p className="mt-2">If you are the only owner of a company, that company and everything in it (its leads, tasks, messages and files) is deleted too. The app shows you this before you confirm. If the company has other owners, or you are a member of its team, the company keeps its own records, including your name on notes and calls you logged.</p>
      <p className="mt-2">If you can’t use the app, contact {contact} with the email address you sign in with, and we delete your account within 30 days. Copies in server backups are removed as those backups expire.</p>

      <h2 className={h2} id="support">Support</h2>
      <p>For help with Zentra, including signing in, a forgotten password or anything not working, contact {contact}. Passwords are reset by your company’s administrator.</p>

      <h2 className={h2}>Changes</h2>
      <p>If this policy changes, the new version is posted on this page with a new date.</p>
    </main>
  );
}
