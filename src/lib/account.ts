// "Create account" and "Delete account" in the phone app. Both work on a person's own sign-in, outside any one company.
import fs from "node:fs";
import path from "node:path";
import { and, count, eq, gt, inArray, ne } from "drizzle-orm";
import { asSystem, db, schema } from "@/db";
import { HttpError } from "./errors";
import { filesDir } from "./files";
import { userByEmail } from "./identity";
import { todayISO } from "./licence";
import { passwordProblem } from "./password";
import { createLicence } from "./provision";

const M = schema.teamMembers, T = schema.tenants, U = schema.users;
const num = (v: string | undefined, fallback: number) => (Number.isInteger(Number(v)) && Number(v) > 0 ? Number(v) : fallback);

/** On unless SIGNUP_ENABLED=0. */
export const signupOn = () => process.env.SIGNUP_ENABLED !== "0";
const TRIAL_DAYS = () => num(process.env.SIGNUP_TRIAL_DAYS, 30);
const TRIAL_USERS = () => num(process.env.SIGNUP_TRIAL_USERS, 5);
const DAILY_MAX = () => num(process.env.SIGNUP_DAILY_MAX, 50);

/** A new person with a new, empty company on a free trial. Returns the company; the caller signs them in. */
export async function signUp(b: Record<string, unknown>) {
  if (!signupOn()) throw new HttpError(403, "New accounts are closed right now. Contact your Zentra provider.");
  const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");
  const name = text(b.name), company = text(b.company), email = text(b.email).toLowerCase(), country = text(b.country);
  if (!name || name.length > 100) throw new HttpError(400, "Add your name.");
  if (!company || company.length > 120) throw new HttpError(400, "Add your company name.");
  if (email.length > 191 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError(400, "Add a valid email address.");
  const problem = passwordProblem(b.password);
  if (problem) throw new HttpError(400, `Password: ${problem}`);

  const old = await userByEmail(email);
  if (old) {
    // A sign-in left over from a deleted company can start again; one an employee record still points to can't be taken.
    const [linked] = await asSystem(() => db.select({ id: M.id }).from(M).where(eq(M.userId, old.id)).limit(1));
    if (linked) throw new HttpError(409, "That email already has a Zentra account. Sign in instead, or ask your company admin for a new password.");
    // Start clean: nothing that was shared with the old sign-in passes to whoever is signing up now.
    await removeSignIn(old.id);
  }
  const [{ n }] = await asSystem(() => db.select({ n: count() }).from(T).where(and(eq(T.selfSignup, true), gt(T.createdAt, new Date(Date.now() - 86400000)))));
  if (n >= DAILY_MAX()) throw new HttpError(429, "Too many new accounts today. Try again tomorrow.");

  const until = new Date(Date.parse(todayISO() + "T00:00:00Z") + TRIAL_DAYS() * 86400000).toISOString().slice(0, 10);
  const { tenant, password } = await createLicence({
    name: company, country: country.slice(0, 60) || "Australia", plan: "Trial", maxUsers: TRIAL_USERS(), validUntil: until,
    notes: "Signed up in the phone app", ownerName: name, ownerEmail: email, ownerPassword: b.password as string, selfSignup: true,
  });
  if (!password) {
    // Someone else was given this email a moment ago, so the company was linked to their sign-in. Undo it.
    await asSystem(() => db.delete(T).where(eq(T.id, tenant.id)));
    throw new HttpError(409, "That email already has a Zentra account. Sign in instead.");
  }
  const user = await userByEmail(email);
  return { tenant, user: user! };
}

/** Deletes a sign-in, and ends anything other companies shared with it (the project's own history stays theirs). */
async function removeSignIn(userId: string) {
  const SH = schema.issueShares;
  await asSystem(async () => {
    await db.update(SH).set({ status: "revoked", respondedAt: new Date(), userId: null, email: "deleted", name: "Deleted account" }).where(eq(SH.userId, userId));
    await db.delete(U).where(eq(U.id, userId));
  });
}

export type DeletionPlan = {
  /** Companies where this person is the only owner: deleted with everything in them. */
  deletes: { id: number; name: string; people: number; leads: number }[];
  /** Companies that carry on; only this person is removed. */
  leaves: { id: number; name: string }[];
};

/** What deleting this sign-in would do. */
export async function deletionPlan(userId: string): Promise<DeletionPlan> {
  return asSystem(async () => {
    const mine = await db.select({ memberId: M.id, role: M.role, canLogin: M.canLogin, id: T.id, name: T.name })
      .from(M).innerJoin(T, eq(T.id, M.tenantId)).where(eq(M.userId, userId)).orderBy(T.name);
    const plan: DeletionPlan = { deletes: [], leaves: [] };
    for (const m of mine) {
      const [{ owners }] = await db.select({ owners: count() }).from(M)
        .where(and(eq(M.tenantId, m.id), eq(M.role, "owner"), eq(M.canLogin, true), ne(M.id, m.memberId)));
      if (m.role === "owner" && m.canLogin && owners === 0) {
        const [{ people }] = await db.select({ people: count() }).from(M).where(and(eq(M.tenantId, m.id), eq(M.canLogin, true), ne(M.id, m.memberId)));
        const [{ leads }] = await db.select({ leads: count() }).from(schema.contacts).where(eq(schema.contacts.tenantId, m.id));
        plan.deletes.push({ id: m.id, name: m.name, people, leads });
      } else plan.leaves.push({ id: m.id, name: m.name });
    }
    return plan;
  });
}

/**
 * Deletes a person's account for good. `agreed` is the list of companies they were told would be deleted;
 * if that has changed since (e.g. another owner left), nothing is deleted.
 * The sign-in goes last, so if anything fails part-way they can sign in and try again.
 */
export async function deleteAccount(userId: string, agreed: number[]) {
  const plan = await deletionPlan(userId);
  const want = plan.deletes.map((d) => d.id).sort((a, b) => a - b).join();
  if (want !== [...agreed].sort((a, b) => a - b).join()) throw new HttpError(409, "Your companies have changed since you opened this page. Check what will be deleted and try again.");

  for (const d of plan.deletes) {
    const { folder, gone } = await asSystem(async () => {
      const people = await db.select({ userId: M.userId }).from(M).where(eq(M.tenantId, d.id));
      const [t] = await db.delete(T).where(eq(T.id, d.id)).returning({ publicId: T.publicId }); // every company table goes with it
      // Sign-ins of its staff that no company uses any more.
      const ids = people.map((p) => p.userId).filter((x): x is string => !!x && x !== userId);
      if (ids.length) {
        const still = new Set((await db.select({ userId: M.userId }).from(M).where(inArray(M.userId, ids))).map((x) => x.userId));
        const gone = ids.filter((x) => !still.has(x));
        return { folder: t?.publicId, gone };
      }
      return { folder: t?.publicId, gone: [] as string[] };
    });
    for (const id of gone) await removeSignIn(id);
    if (folder && /^[\w-]+$/.test(folder)) await fs.promises.rm(path.join(filesDir(), folder), { recursive: true, force: true }).catch((e) => console.error("[account] uploaded files", e));
  }
  await asSystem(() => db.delete(M).where(eq(M.userId, userId)));
  await removeSignIn(userId);
  return plan;
}
