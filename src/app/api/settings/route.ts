import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { HttpError, can, tenantApi } from "@/lib/auth";
import { asPlatform, currentTenantId, db, schema } from "@/db";
import { getPublicSettings, getSettings, SECRET_FIELDS } from "@/lib/settings";

export const dynamic = "force-dynamic";

/** Which Config page owns each setting. */
const PAGE: Record<string, string> = { companyName: "cfg_company", logoDataUrl: "cfg_company", brandColor: "cfg_company", timezone: "cfg_company", locale: "cfg_company", currency: "cfg_company", dialCode: "cfg_company" };
const pageOf = (k: string) => PAGE[k] ?? (/^(email|smtp)/.test(k) ? "cfg_emails" : "cfg_integrations");

export const GET = tenantApi(async (_req, me) => {
  if (!["cfg_company", "cfg_emails", "cfg_integrations"].some((k) => can(me, k, 2))) throw new HttpError(403, "Your role doesn't include company settings.");
  return NextResponse.json(await getPublicSettings());
});

const ALLOWED = [
  "companyName", "logoDataUrl", "brandColor", "timezone", "locale", "currency", "dialCode",
  "emailEnabled", "smtpHost", "smtpPort", "smtpSecure", "smtpUser", "smtpPass", "emailFromName", "emailFrom", "emailReplyTo",
  "metaEnabled", "metaVerifyToken", "metaAppSecret", "metaPageAccessToken", "metaDatasetId", "metaCapiToken", "metaApiVersion", "metaTestEventCode",
  "googleEnabled", "googleWebhookKey", "googleDeveloperToken", "googleClientId", "googleClientSecret", "googleRefreshToken",
  "googleCustomerId", "googleLoginCustomerId", "googleApiVersion", "syncRules",
] as const;
const REQUIRED = ["companyName", "brandColor", "timezone", "locale", "currency", "dialCode", "metaApiVersion", "googleApiVersion"];

export const PATCH = tenantApi(async (req, me) => {
  const body = await req.json();
  const denied = Object.keys(body).filter((k) => (ALLOWED as readonly string[]).includes(k) && !can(me, pageOf(k), 2));
  if (denied.length) throw new HttpError(403, "Your role can't change those settings.");
  const data: Record<string, unknown> = {};
  for (const k of ALLOWED) {
    if (!(k in body)) continue;
    let v = body[k];
    // Masked secrets come back unchanged from the form — keep the stored value.
    if ((SECRET_FIELDS as readonly string[]).includes(k) && typeof v === "string" && v.startsWith("••••")) continue;
    if (k === "smtpPort") v = v ? Number(v) : null;
    if (typeof v === "string") v = v.trim();
    if (v === "") { if (REQUIRED.includes(k)) continue; v = null; }
    data[k] = v;
  }
  if (typeof data.logoDataUrl === "string" && data.logoDataUrl.length > 1_500_000)
    return NextResponse.json({ error: "That logo is over 1 MB. Use a smaller PNG or SVG." }, { status: 400 });
  if (typeof data.companyName === "string" && data.companyName.length > 120) throw new HttpError(400, "Keep the company name under 120 characters.");
  await getSettings();
  const tid = currentTenantId();
  await db.update(schema.settings).set(data).where(eq(schema.settings.tenantId, tid));
  // The company list, sign-in picker and platform console use the licence's name; keep it the same.
  if (typeof data.companyName === "string") {
    const name = data.companyName;
    await asPlatform(() => db.update(schema.tenants).set({ name }).where(eq(schema.tenants.id, tid)));
  }
  return NextResponse.json(await getPublicSettings());
});
