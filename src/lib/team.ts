import { and, count, eq, ne } from "drizzle-orm";
import { asPlatform, db, savepoint, schema } from "@/db";
import { HttpError } from "./errors";
import type { Me } from "./auth";
import { assertMayResetUser, findOrCreateUser, otherMemberships, resetUserPassword, userByEmail } from "./identity";

const M = schema.teamMembers;
const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);

async function seatsUsed(exceptId?: string) {
  const [{ n }] = await db.select({ n: count() }).from(M).where(and(eq(M.canLogin, true), exceptId ? ne(M.id, exceptId) : undefined));
  return n;
}
async function ownersWithLogin(exceptId?: string) {
  const [{ n }] = await db.select({ n: count() }).from(M).where(and(eq(M.canLogin, true), eq(M.role, "owner"), exceptId ? ne(M.id, exceptId) : undefined));
  return n;
}

export type SaveResult = { id: string; password: string | null; linkedExisting: boolean };

/**
 * Create or update an employee. `access` is "owner" or a role id.
 * Switching on sign-in links them to their existing Zentra sign-in (same email in another company)
 * or creates one and returns its one-time password.
 */
export async function saveMember(me: Me, b: Record<string, unknown>): Promise<SaveResult> {
  const name = str(b.name);
  if (!name) throw new HttpError(400, "Add a name.");
  const email = str(b.email)?.toLowerCase() ?? null;
  const canLogin = Boolean(b.canLogin);
  const id = str(b.id);

  const [before] = id ? await db.select().from(M).where(eq(M.id, id)) : [];
  if (id && !before) throw new HttpError(404, "Employee not found");

  let access = str(b.access) ?? (before ? (before.role === "owner" ? "owner" : before.roleId) : null);
  if (!access) {
    const [member] = await db.select({ id: schema.roles.id }).from(schema.roles).where(eq(schema.roles.name, "Member"));
    access = member?.id ?? null;
  }
  const role = access === "owner" ? "owner" : "member";
  const roleId = access === "owner" ? null : access;
  if (roleId) {
    const [r] = await db.select({ id: schema.roles.id }).from(schema.roles).where(eq(schema.roles.id, roleId));
    if (!r) throw new HttpError(400, "Pick a role.");
  }

  const touchesOwner = role === "owner" || before?.role === "owner";
  if (touchesOwner && me.role !== "owner" && !me.support) throw new HttpError(403, "Only an owner can add or change owners.");
  if (before && me.id === before.id) {
    if (!canLogin) throw new HttpError(400, "You can't switch off your own sign-in.");
    if (role !== before.role || roleId !== before.roleId) throw new HttpError(400, "Ask another owner or admin to change your access.");
  }
  if (canLogin && !email) throw new HttpError(400, "Add an email so they can sign in.");
  if (canLogin && !before?.canLogin && (await seatsUsed(id ?? undefined)) >= me.tenant.maxUsers)
    throw new HttpError(400, `Your licence allows ${me.tenant.maxUsers} users with sign-in, and they're all in use.`);
  if (before?.role === "owner" && before.canLogin && (role !== "owner" || !canLogin) && (await ownersWithLogin(before.id)) === 0)
    throw new HttpError(400, "A workspace needs at least one owner who can sign in.");

  const pick = (k: string, cur: unknown) => (k in b ? str(b[k]) : (cur as string | null) ?? null);
  const data: Partial<typeof M.$inferInsert> = {
    name, email, role, roleId, canLogin,
    color: typeof b.color === "string" ? b.color : before?.color ?? "#64748B",
    active: b.active === undefined ? before?.active ?? true : Boolean(b.active),
    phone: pick("phone", before?.phone), employeeCode: pick("employeeCode", before?.employeeCode),
    designationId: pick("designationId", before?.designationId), departmentId: pick("departmentId", before?.departmentId),
    shiftId: pick("shiftId", before?.shiftId), managerId: pick("managerId", before?.managerId), joinedOn: pick("joinedOn", before?.joinedOn),
  };
  if (data.managerId && data.managerId === id) throw new HttpError(400, "Someone can't report to themselves.");

  // Sign-in identity.
  let password: string | null = null, linkedExisting = false;
  if (before?.userId && email && email !== (before.email ?? "").toLowerCase()) {
    if ((await otherMemberships(before.userId, me.tenant.id)).length)
      throw new HttpError(400, "This person also signs in to other companies, so their sign-in email can't be changed here. Ask the platform admin.");
    const clash = await userByEmail(email);
    if (clash && clash.id !== before.userId) throw new HttpError(400, "That email already signs in to Zentra.");
    await asPlatform(() => db.update(schema.users).set({ email, name }).where(eq(schema.users.id, before.userId!)));
  }
  if (canLogin && !before?.userId) {
    const r = await findOrCreateUser(email!, name);
    const [dup] = await db.select({ id: M.id }).from(M).where(and(eq(M.userId, r.user.id), id ? ne(M.id, id) : undefined));
    if (dup) throw new HttpError(400, "That person is already in this company's employee list.");
    data.userId = r.user.id; password = r.password; linkedExisting = !r.password;
  }

  const [m] = await savepoint(() => before
    ? db.update(M).set(data).where(eq(M.id, before.id)).returning({ id: M.id })
    : db.insert(M).values(data as typeof M.$inferInsert).returning({ id: M.id }));
  return { id: m.id, password, linkedExisting };
}

export async function resetMemberPassword(me: Me, id: string) {
  const [m] = await db.select().from(M).where(eq(M.id, id));
  if (!m) throw new HttpError(404, "Employee not found");
  if (!m.canLogin || !m.userId) throw new HttpError(400, "Switch on sign-in for this person first.");
  if (m.role === "owner" && me.role !== "owner" && !me.support) throw new HttpError(403, "Only an owner can reset an owner's password.");
  if (!me.support) await assertMayResetUser(m.userId, me.tenant.id, me.userId);
  return resetUserPassword(m.userId);
}

export async function removeMember(me: Me, id: string) {
  const [m] = await db.select().from(M).where(eq(M.id, id));
  if (!m) return;
  if (m.id === me.id) throw new HttpError(400, "You can't remove yourself.");
  if (m.role === "owner" && me.role !== "owner" && !me.support) throw new HttpError(403, "Only an owner can remove an owner.");
  if (m.role === "owner" && m.canLogin && (await ownersWithLogin(m.id)) === 0) throw new HttpError(400, "A workspace needs at least one owner who can sign in.");
  await db.delete(M).where(eq(M.id, id));   // their sign-in stays for any other companies
}
