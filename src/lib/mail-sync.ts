import { asSystem, db, schema, withTenant } from "@/db";
import { eq } from "drizzle-orm";

/** Every minute: companies that have connected mailboxes get them synced (each at most every 3 minutes). */
export async function mailJob() {
  const ids = await asSystem(() => db.selectDistinct({ t: schema.mailAccounts.tenantId }).from(schema.mailAccounts).where(eq(schema.mailAccounts.active, true)));
  const { syncDueMailboxes } = await import("./mail");
  for (const { t } of ids) {
    const [ten] = await asSystem(() => db.select().from(schema.tenants).where(eq(schema.tenants.id, t)));
    if (!ten || ten.status !== "active") continue;
    try { await withTenant(t, () => syncDueMailboxes(), { publicId: ten.publicId, name: ten.name }); }
    catch (e) { console.error("[mail]", e instanceof Error ? e.message : e); }
  }
}
