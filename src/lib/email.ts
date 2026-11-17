import nodemailer from "nodemailer";
import { eq } from "drizzle-orm";
import { currentTenantInfo, db, schema } from "@/db";
import { getSettings } from "./settings";
import type { Contact, TeamMember } from "@/db/schema";

type ContactWithOwner = Contact & { owner?: TeamMember | null };

export function renderTemplate(text: string, c: ContactWithOwner, companyName: string) {
  const vars: Record<string, string> = {
    first_name: c.firstName || c.fullName.split(" ")[0] || "there",
    full_name: c.fullName,
    email: c.email ?? "",
    phone: c.phone ?? "",
    course: c.course ?? "your course",
    company_name: companyName,
    owner_name: c.owner?.name ?? companyName,
  };
  return text.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, k) => vars[k] ?? "");
}

function wrapHtml(body: string, brand: string, company: string, logo?: string | null) {
  const paragraphs = body
    .split(/\n{2,}/)
    .map((p) => `<p style="margin:0 0 16px;line-height:1.6">${p.replace(/\n/g, "<br/>")}</p>`)
    .join("");
  return `<!doctype html><html><body style="margin:0;background:#F1F4F7;font-family:-apple-system,Segoe UI,Helvetica,Arial,sans-serif;color:#16202E">
<table width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 12px">
<table width="560" cellpadding="0" cellspacing="0" style="background:#fff;border-radius:14px;overflow:hidden;max-width:100%">
<tr><td style="height:6px;background:${brand}"></td></tr>
<tr><td style="padding:28px 32px 4px">${
    logo ? `<table cellpadding="0" cellspacing="0"><tr><td><img src="${logo}" alt="" width="36" height="36" style="display:block;border-radius:8px"/></td><td style="padding-left:10px;font-size:17px;font-weight:600">${company}</td></tr></table>` : `<strong style="font-size:18px">${company}</strong>`
  }</td></tr>
<tr><td style="padding:16px 32px 28px;font-size:15px">${paragraphs}</td></tr>
</table><p style="font-size:12px;color:#7A8594">${company}</p></td></tr></table></body></html>`;
}

/**
 * Sends the template attached to `stage` (if any, and enabled) to the contact.
 * When SMTP isn't configured the email is stored as a "preview" so nothing is lost.
 */
export async function sendStageEmail(contactId: string, stage: string, actor = "System") {
  const tpl = await db.query.emailTemplates.findFirst({ where: eq(schema.emailTemplates.triggerStage, stage) });
  if (!tpl || !tpl.enabled) return null;

  const contact = await db.query.contacts.findFirst({ where: eq(schema.contacts.id, contactId), with: { owner: { columns: schema.OWNER_COLUMNS } } });
  if (!contact) return null;
  if (!contact.email || contact.emailOptOut) {
    await db.insert(schema.activities).values({
      contactId, type: "email", actor,
      title: `“${tpl.name}” email not sent`,
      detail: !contact.email ? "Contact has no email address." : "Contact has opted out of email.",
    });
    return null;
  }

  const s = await getSettings();
  const subject = renderTemplate(tpl.subject, contact, s.companyName);
  const text = renderTemplate(tpl.body, contact, s.companyName);
  const appUrl = (process.env.APP_URL || "").replace(/\/$/, "");
  const pub = currentTenantInfo()?.publicId;
  const html = wrapHtml(text, s.brandColor, s.companyName, appUrl && pub ? `${appUrl}/api/logo/${pub}` : null);

  let status = "preview";
  let error: string | null = null;

  if (s.emailEnabled && s.smtpHost && s.emailFrom) {
    try {
      const transport = nodemailer.createTransport({
        host: s.smtpHost,
        port: s.smtpPort ?? 587,
        secure: s.smtpSecure,
        auth: s.smtpUser ? { user: s.smtpUser, pass: s.smtpPass ?? "" } : undefined,
      });
      await transport.sendMail({
        from: s.emailFromName ? `"${s.emailFromName}" <${s.emailFrom}>` : s.emailFrom,
        replyTo: s.emailReplyTo || undefined,
        to: contact.email,
        subject,
        text,
        html,
      });
      status = "sent";
    } catch (e) {
      status = "failed";
      error = e instanceof Error ? e.message : String(e);
    }
  } else {
    error = "Email sending is off. Turn it on in Settings → Email to deliver automatically.";
  }

  const [log] = await db.insert(schema.emailLogs).values({
    contactId, template: tpl.name, to: contact.email, subject, body: text, status, error,
  }).returning();
  await db.insert(schema.activities).values({
      contactId, type: "email", actor,
      title:
        status === "sent" ? `Sent “${tpl.name}” email` :
        status === "failed" ? `“${tpl.name}” email failed` : `Queued “${tpl.name}” email (preview only)`,
      detail: error ?? `To ${contact.email} — ${subject}`,
  });
  return log;
}

export async function sendTestEmail(to: string) {
  const s = await getSettings();
  if (!s.smtpHost || !s.emailFrom) throw new Error("Add an SMTP host and From address first.");
  const transport = nodemailer.createTransport({
    host: s.smtpHost, port: s.smtpPort ?? 587, secure: s.smtpSecure,
    auth: s.smtpUser ? { user: s.smtpUser, pass: s.smtpPass ?? "" } : undefined,
  });
  await transport.sendMail({
    from: s.emailFromName ? `"${s.emailFromName}" <${s.emailFrom}>` : s.emailFrom,
    to, subject: `${s.companyName}: test email`,
    text: "Your email settings work.",
    html: wrapHtml("Your email settings work.", s.brandColor, s.companyName),
  });
}
