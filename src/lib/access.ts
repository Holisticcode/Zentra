// Which companies a person can open. An admin can give someone access only to companies the admin
// also manages; each company gets its own employee row and role, so nothing is shared between them.
import { and, count, eq, ne } from "drizzle-orm";
import { asSystem, db, schema, withTenant } from "@/db";
import { HttpError } from "./errors";
import { level } from "./permissions";
import { licenceState } from "./licence";
import type { Me } from "./auth";

const M = schema.teamMembers, R = schema.roles, T = schema.tenants;

type Managed = { id: number; name: string; isOwner: boolean; maxUsers: number };

/** Companies where `userId` may manage employees (owner, or a role with Employees at full access). */
async function managedBy(userId: string): Promise<Managed[]> {
  const rows = await asSystem(() => db.select({ id: T.id, name: T.name, status: T.status, validUntil: T.validUntil, pausedFrom: T.pausedFrom, pausedUntil: T.pausedUntil, maxUsers: T.maxUsers, role: M.role, perms: R.permissions })
    .from(M).innerJoin(T, eq(T.id, M.tenantId)).leftJoin(R, eq(R.id, M.roleId))
    .where(and(eq(M.userId, userId), eq(M.canLogin, true))).orderBy(T.name));
  return rows
    .filter((r) => !licenceState(r).blocked && (r.role === "owner" || level(r.perms ?? {}, "cfg_employees") >= 2))
    .map((r) => ({ id: r.id, name: r.name, isOwner: r.role === "owner", maxUsers: r.maxUsers }));
}

/** The person (a sign-in) behind an employee of the current company. */
async function personOf(me: Me, memberId: string) {
  return withTenant(me.tenant.id, async () => {
    const [m] = await db.select().from(M).where(eq(M.id, memberId));
    if (!m) throw new HttpError(404, "Employee not found");
    if (!m.userId || !m.canLogin) throw new HttpError(400, "Switch on sign-in for this person first.");
    return m;
  });
}

export type CompanyAccess = {
  id: number; name: string; current: boolean; canOwner: boolean;
  access: string | null;                       // "owner", a role id, or null (no access)
  roles: { id: string; name: string }[];
  seatsLeft: number;
};

/** The admin's other companies (for a new employee): roles and sign-ins left in each. */
export async function listManagedCompanies(me: Me): Promise<CompanyAccess[]> {
  if (!me.userId) return [];
  const out: CompanyAccess[] = [];
  for (const c of await managedBy(me.userId)) {
    if (c.id === me.tenant.id) continue;
    out.push(await withTenant(c.id, async () => {
      const roles = await db.select({ id: R.id, name: R.name }).from(R).orderBy(R.name);
      const [{ n }] = await db.select({ n: count() }).from(M).where(eq(M.canLogin, true));
      return { id: c.id, name: c.name, current: false, canOwner: c.isOwner, roles, access: null, seatsLeft: Math.max(0, c.maxUsers - n) };
    }));
  }
  return out;
}

export async function listCompanyAccess(me: Me, memberId: string): Promise<{ person: string; companies: CompanyAccess[] }> {
  if (!me.userId) throw new HttpError(400, "Support sessions can't manage company access.");
  const person = await personOf(me, memberId);
  const out: CompanyAccess[] = [];
  for (const c of await managedBy(me.userId)) {
    out.push(await withTenant(c.id, async () => {
      const [mine] = await db.select().from(M).where(eq(M.userId, person.userId!));
      const roles = await db.select({ id: R.id, name: R.name }).from(R).orderBy(R.name);
      const [{ n }] = await db.select({ n: count() }).from(M).where(eq(M.canLogin, true));
      return {
        id: c.id, name: c.name, current: c.id === me.tenant.id, canOwner: c.isOwner, roles,
        access: mine?.canLogin ? (mine.role === "owner" ? "owner" : mine.roleId) : null,
        seatsLeft: Math.max(0, c.maxUsers - n),
      };
    }));
  }
  return { person: person.name, companies: out };
}
/** Give, change or remove one person's access to another company the admin manages. */
export async function setCompanyAccess(me: Me, memberId: string, tenantId: number, access: string | null) {
  if (!me.userId) throw new HttpError(400, "Support sessions can't manage company access.");
  if (tenantId === me.tenant.id) throw new HttpError(400, "Change access for this company with Edit.");
  const company = (await managedBy(me.userId)).find((c) => c.id === tenantId);
  if (!company) throw new HttpError(403, "You can only give access to companies where you manage employees.");
  if (access === "owner" && !company.isOwner) throw new HttpError(403, `Only an owner of ${company.name} can add owners there.`);
  const person = await personOf(me, memberId);
  if (person.userId === me.userId) throw new HttpError(400, "Ask another admin to change your own access.");
  const t = company;

  await withTenant(tenantId, async () => {
    const [cur] = await db.select().from(M).where(eq(M.userId, person.userId!));
    if (cur?.role === "owner" && !company.isOwner) throw new HttpError(403, `Only an owner of ${company.name} can change an owner's access.`);
    if (access === null) {
      if (!cur?.canLogin) return;
      if (cur.role === "owner") {
        const [{ n }] = await db.select({ n: count() }).from(M).where(and(eq(M.role, "owner"), eq(M.canLogin, true), ne(M.id, cur.id)));
        if (n === 0) throw new HttpError(400, `${company.name} needs at least one owner who can sign in.`);
      }
      await db.update(M).set({ canLogin: false }).where(eq(M.id, cur.id));
      return;
    }
    const roleId = access === "owner" ? null : access;
    if (roleId) {
      const [r] = await db.select({ id: R.id }).from(R).where(eq(R.id, roleId));
      if (!r) throw new HttpError(400, "Pick a role from that company.");
    }
    if (!cur?.canLogin) {
      const [{ n }] = await db.select({ n: count() }).from(M).where(eq(M.canLogin, true));
      if (n >= t.maxUsers) throw new HttpError(400, `${company.name}'s licence allows ${t.maxUsers} users with sign-in, and they're all in use.`);
    }
    const role = access === "owner" ? "owner" : "member";
    if (cur) {
      if (cur.role === "owner" && role !== "owner") {
        const [{ n }] = await db.select({ n: count() }).from(M).where(and(eq(M.role, "owner"), eq(M.canLogin, true), ne(M.id, cur.id)));
        if (n === 0) throw new HttpError(400, `${company.name} needs at least one owner who can sign in.`);
      }
      await db.update(M).set({ role, roleId, canLogin: true }).where(eq(M.id, cur.id));
    } else {
      await db.insert(M).values({ name: person.name, email: person.email, phone: person.phone, color: person.color, role, roleId, canLogin: true, userId: person.userId });
    }
  }, { publicId: "", name: company.name });
}

