import { eq } from "drizzle-orm";
import { asSystem, db, schema, withTenant } from "@/db";
import { HttpError } from "./errors";
import { seedCompanyDefaults } from "./defaults";
import { adminPasswordProblem, licenceKey, randomToken } from "./password";
import { findOrCreateUser, userByEmail } from "./identity";

export type NewLicence = {
  name: string; country: string; plan: string; maxUsers: number; validUntil: string; notes?: string | null;
  ownerName: string; ownerEmail: string;
  /** Starting password typed by the platform admin; generated when empty. */
  ownerPassword?: string | null;
  /** Made by the person themselves in the phone app (or from a company that was). */
  selfSignup?: boolean;
  /** The owner is the signed-in person asking, so their existing sign-in is theirs to use. */
  samePerson?: boolean;
};

/** True if this email already has a Zentra sign-in (it will be linked rather than duplicated). */
export async function loginEmailTaken(email: string) {
  return Boolean(await userByEmail(email));
}

export function validateLicence(b: Partial<NewLicence>, needOwner: boolean) {
  if (!b.name?.trim()) throw new HttpError(400, "Add the company name.");
  if (!Number.isInteger(b.maxUsers) || b.maxUsers! < 1 || b.maxUsers! > 1000) throw new HttpError(400, "Users must be between 1 and 1000.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(b.validUntil ?? "")) throw new HttpError(400, "Pick a valid-until date.");
  if (needOwner) {
    if (!b.ownerName?.trim()) throw new HttpError(400, "Add the owner's name.");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(b.ownerEmail?.trim() ?? "")) throw new HttpError(400, "Add the owner's sign-in email.");
    if (b.ownerPassword) { const p = adminPasswordProblem(b.ownerPassword); if (p) throw new HttpError(400, `Starting password: ${p}`); }
  }
}

/**
 * New company: licence row, default settings and emails, and its owner.
 * If the owner already signs in to Zentra (another company), they're linked and keep their password
 * (password is null); otherwise a sign-in is created and its one-time password returned.
 */
export async function createLicence(b: NewLicence, opts: { demo?: boolean } = {}) {
  validateLicence(b, true);
  const email = b.ownerEmail.trim().toLowerCase();

  const [t] = await asSystem(() => db.insert(schema.tenants).values({
    name: b.name.trim(), country: b.country || "Australia", plan: b.plan || "Starter",
    maxUsers: b.maxUsers, validUntil: b.validUntil, notes: b.notes?.trim() || null, selfSignup: b.selfSignup ?? false,
    licenceKey: licenceKey(), publicId: randomToken(12), webhookToken: randomToken(24),
  }).returning());

  let password: string | null = null;
  try {
    const login = await findOrCreateUser(email, b.ownerName.trim(), b.ownerPassword || null, { samePerson: b.samePerson });
    password = login.password;
    await withTenant(t.id, async () => {
      await seedCompanyDefaults(t.name, t.country);
      await db.insert(schema.teamMembers).values({
        name: b.ownerName.trim(), email, role: "owner", canLogin: true, userId: login.user.id, color: "#5B47E0",
      });
      if (opts.demo) await (await import("@/db/demo")).seedDemoData();
    }, { publicId: t.publicId, name: t.name });
  } catch (e) {
    await asSystem(() => db.delete(schema.tenants).where(eq(schema.tenants.id, t.id)));
    throw e;
  }
  return { tenant: t, password };
}
