// Sign-in identities (zentra_users). A person has one sign-in and a team member row in each company.
import { and, eq, ne, sql } from "drizzle-orm";
import { asPlatform, db, schema } from "@/db";
import { HttpError } from "./errors";
import { generatePassword, hashPassword } from "./password";
import { open as unseal, seal } from "./secretbox";

const U = schema.users, M = schema.teamMembers;

export async function userByEmail(email: string) {
  const [u] = await asPlatform(() => db.select().from(U).where(sql`lower(${U.email}) = ${email.trim().toLowerCase()}`));
  return u ?? null;
}

/** Columns to store for a password: the hash that sign-in checks, and an encrypted copy platform admins can show. */
export function passwordColumns(pw: string) {
  return { passwordHash: hashPassword(pw), passwordEnc: seal(pw) };
}

/** The person's current password, or null if it was set before passwords could be shown. */
export async function revealUserPassword(userId: string) {
  const [u] = await asPlatform(() => db.select({ enc: U.passwordEnc }).from(U).where(eq(U.id, userId)));
  if (!u?.enc) return null;
  try { return unseal(u.enc); } catch { return null; }
}

/**
 * True if a company the platform set up lets this sign-in in. Accounts people make themselves (phone app) don't prove
 * the email is theirs, so on their own they can't be linked to other companies or to Taskboard by email.
 */
export async function emailVouched(userId: string) {
  const [m] = await asPlatform(() => db.select({ id: M.id }).from(M).innerJoin(schema.tenants, eq(schema.tenants.id, M.tenantId))
    .where(and(eq(M.userId, userId), eq(M.canLogin, true), eq(schema.tenants.selfSignup, false))).limit(1));
  return Boolean(m);
}

/** Existing sign-in for this email, or a new one with a password (the one given, or a generated one). */
export async function findOrCreateUser(email: string, name: string, chosen?: string | null, opts: { samePerson?: boolean } = {}) {
  const existing = await userByEmail(email);
  if (existing) {
    // A sign-in that no company uses any more (e.g. its only company was removed) is reissued.
    const [inUse] = await asPlatform(() => db.select({ id: M.id }).from(M).where(and(eq(M.userId, existing.id), eq(M.canLogin, true))).limit(1));
    if (inUse && !opts.samePerson && !(await emailVouched(existing.id)))
      throw new HttpError(409, "Someone made their own Zentra account with this email, and it hasn't been confirmed. Ask them to delete that account, or ask your Zentra provider to confirm it, then add them again.");
    if (inUse) return { user: existing, password: null as string | null };
    const password = await resetUserPassword(existing.id, chosen);
    if (name) await asPlatform(() => db.update(U).set({ name }).where(eq(U.id, existing.id)));
    return { user: existing, password };
  }
  const password = chosen || generatePassword();
  const [user] = await asPlatform(() => db.insert(U).values({ email: email.trim().toLowerCase(), name, ...passwordColumns(password) }).returning());
  return { user, password };
}

/** Other companies (besides `tenantId`) where this sign-in can sign in. */
export async function otherMemberships(userId: string, tenantId: number) {
  return asPlatform(() => db.select({ tenantId: M.tenantId, role: M.role }).from(M)
    .where(and(eq(M.userId, userId), eq(M.canLogin, true), ne(M.tenantId, tenantId))));
}

/**
 * A password reset changes the sign-in for every company the person belongs to, so it's only
 * allowed when the person asking is an owner in all of those companies too.
 */
export async function assertMayResetUser(userId: string, tenantId: number, actorUserId: string | null) {
  const others = await otherMemberships(userId, tenantId);
  if (!others.length) return;
  if (!actorUserId) throw new HttpError(403, "This person also signs in to other companies. Ask the platform admin to reset their password.");
  const mine = await asPlatform(() => db.select({ tenantId: M.tenantId }).from(M).where(and(eq(M.userId, actorUserId), eq(M.role, "owner"), eq(M.canLogin, true))));
  if (!others.every((o) => mine.some((x) => x.tenantId === o.tenantId)))
    throw new HttpError(403, "This person also signs in to companies you don't own. Ask the platform admin to reset their password.");
}

/** New password (the one given, or a generated one). Signs the person out everywhere. */
export async function resetUserPassword(userId: string, chosen?: string | null) {
  const password = chosen || generatePassword();
  await asPlatform(() => db.update(U).set({ ...passwordColumns(password), sessionVersion: sql`${U.sessionVersion} + 1` }).where(eq(U.id, userId)));
  return password;
}
