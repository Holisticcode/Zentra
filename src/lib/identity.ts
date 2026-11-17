// Sign-in identities (zentra_users). A person has one sign-in and a team member row in each company.
import { and, eq, ne, sql } from "drizzle-orm";
import { asPlatform, db, schema } from "@/db";
import { HttpError } from "./errors";
import { generatePassword, hashPassword } from "./password";

const U = schema.users, M = schema.teamMembers;

export async function userByEmail(email: string) {
  const [u] = await asPlatform(() => db.select().from(U).where(sql`lower(${U.email}) = ${email.trim().toLowerCase()}`));
  return u ?? null;
}

/** Existing sign-in for this email, or a new one with a one-time password. */
export async function findOrCreateUser(email: string, name: string) {
  const existing = await userByEmail(email);
  if (existing) {
    // A sign-in that no company uses any more (e.g. its only company was removed) is reissued.
    const [inUse] = await asPlatform(() => db.select({ id: M.id }).from(M).where(and(eq(M.userId, existing.id), eq(M.canLogin, true))).limit(1));
    if (inUse) return { user: existing, password: null as string | null };
    const password = await resetUserPassword(existing.id);
    if (name) await asPlatform(() => db.update(U).set({ name }).where(eq(U.id, existing.id)));
    return { user: existing, password };
  }
  const password = generatePassword();
  const [user] = await asPlatform(() => db.insert(U).values({ email: email.trim().toLowerCase(), name, passwordHash: hashPassword(password) }).returning());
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

export async function resetUserPassword(userId: string) {
  const password = generatePassword();
  await asPlatform(() => db.update(U).set({ passwordHash: hashPassword(password), sessionVersion: sql`${U.sessionVersion} + 1` }).where(eq(U.id, userId)));
  return password;
}
