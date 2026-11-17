import { eq } from "drizzle-orm";
import { asSystem, db, schema, withTenant } from "@/db";

/** Finds the company a webhook URL belongs to (the token is the secret last part of the URL). */
export async function tenantForWebhook(token: string) {
  if (!/^[a-f0-9]{32,96}$/.test(token)) return null;
  const [t] = await asSystem(() => db.select().from(schema.tenants).where(eq(schema.tenants.webhookToken, token)));
  return t ?? null;
}

export async function tenantForPublicId(publicId: string) {
  if (!/^[a-f0-9]{16,64}$/.test(publicId)) return null;
  const [t] = await asSystem(() => db.select().from(schema.tenants).where(eq(schema.tenants.publicId, publicId)));
  return t ?? null;
}

/** Runs fn as the company that owns this webhook token, or returns null if there's no such company. */
export async function asWebhookTenant<T>(token: string, fn: () => Promise<T>) {
  const t = await tenantForWebhook(token);
  if (!t) return null;
  return { value: await withTenant(t.id, fn, { publicId: t.publicId, name: t.name }) };
}
