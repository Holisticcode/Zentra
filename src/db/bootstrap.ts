/**
 * Server setup helper, run by deploy/install.sh and deploy/update.sh after migrations:
 *   - creates the first platform admin if there is none (--admin-email, --admin-name)
 *   - gives any company without a sign-in an owner login with the same email (upgrades from
 *     the single-company version)
 *   - --demo: adds a sample company with demo leads if there are no companies yet
 * Prints one-time passwords; they aren't stored anywhere in readable form.
 */
import "dotenv/config";
import { count, eq, sql } from "drizzle-orm";
import { asSystem, closePools, db, schema, withTenant } from "./index";
import { generatePassword, hashPassword } from "../lib/password";
import { addMonths, todayISO } from "../lib/licence";

const arg = (k: string) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : undefined; };
const email = arg("--admin-email")?.trim().toLowerCase();
const name = arg("--admin-name")?.trim() || "Platform admin";
const demo = process.argv.includes("--demo");

async function main() {
  const A = schema.platformAdmins, T = schema.tenants, M = schema.teamMembers;
  await asSystem(async () => {
    const [{ n }] = await db.select({ n: count() }).from(A);
    if (n === 0) {
      if (!email) throw new Error("No platform admin yet. Run again with --admin-email you@example.com");
      const pw = generatePassword();
      await db.insert(A).values({ name, email, passwordHash: hashPassword(pw) });
      console.log(`PLATFORM_ADMIN ${email} ${pw}`);
    }

    // Companies created before master data existed get the standard lists once.
    for (const t of await db.select().from(T)) {
      const [{ n: items }] = await db.select({ n: count() }).from(schema.masterItems).where(eq(schema.masterItems.tenantId, t.id));
      if (items === 0) {
        const { seedMasterData } = await import("../lib/defaults");
        await withTenant(t.id, () => seedMasterData());
      }
    }

    for (const t of await db.select().from(T)) {
      const [{ n: logins }] = await db.select({ n: count() }).from(M).where(sql`${M.tenantId} = ${t.id} and ${M.canLogin}`);
      if (logins > 0 || !email) continue;
      const { findOrCreateUser } = await import("../lib/identity");
      const login = await findOrCreateUser(email, name);
      await withTenant(t.id, () => db.insert(M).values({ name, email, role: "owner", canLogin: true, userId: login.user.id, color: "#5B47E0" }));
      console.log(login.password ? `COMPANY_OWNER ${t.name} | ${email} ${login.password}` : `NOTE ${email} is now also an owner of ${t.name} (same password).`);
    }

    if (demo) {
      const [{ n: companies }] = await db.select({ n: count() }).from(T);
      if (companies === 0) {
        const { createLicence } = await import("../lib/provision");
        const ownerEmail = `owner@demo.${(email ?? "zentra.local").split("@")[1] ?? "zentra.local"}`;
        const r = await createLicence({ name: "Demo Academy", country: "Australia", plan: "Custom", maxUsers: 5, validUntil: addMonths(todayISO(), 12), ownerName: "Demo Owner", ownerEmail }, { demo: true });
        if (r.password) console.log(`COMPANY_OWNER ${r.tenant.name} | ${ownerEmail} ${r.password}`);
      }
    }
  });
}

main()
  .catch((e) => { console.error(e instanceof Error ? e.message : e); process.exitCode = 1; })
  .finally(() => closePools());
