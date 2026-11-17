import { eq } from "drizzle-orm";
import { currentTenantId, db, schema } from "@/db";

export async function getSettings() {
  const tid = currentTenantId();
  const [row] = await db.select().from(schema.settings).where(eq(schema.settings.tenantId, tid));
  if (row) return row;
  const [created] = await db.insert(schema.settings).values({}).onConflictDoNothing().returning();
  return created ?? (await db.select().from(schema.settings).where(eq(schema.settings.tenantId, tid)))[0];
}

export const SECRET_FIELDS = [
  "onedriveTokenEnc",
  "smtpPass", "metaAppSecret", "metaPageAccessToken", "metaCapiToken",
  "googleClientSecret", "googleRefreshToken", "googleDeveloperToken", "driveRefreshToken",
] as const;

/** Settings safe to send to the browser (secrets masked). */
export async function getPublicSettings() {
  const s = await getSettings();
  const out: Record<string, unknown> = { ...s };
  for (const k of SECRET_FIELDS) {
    const v = s[k];
    out[k] = v ? "••••••" + v.slice(-4) : "";
  }
  return out as typeof s;
}
export type PublicSettings = Awaited<ReturnType<typeof getPublicSettings>>;
