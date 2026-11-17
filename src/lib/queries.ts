import { count, desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { buildOrder, buildWhere } from "./contact-query";

export async function listContacts(f: Record<string, string | undefined>) {
  const per = Math.min(Number(f.per) || 50, 200);
  const page = Math.max(Number(f.page) || 1, 1);
  const where = buildWhere(f);
  const [items, [{ n }]] = await Promise.all([
    db.query.contacts.findMany({ where, orderBy: buildOrder(f), offset: (page - 1) * per, limit: per, with: { owner: { columns: schema.OWNER_COLUMNS } } }),
    db.select({ n: count() }).from(schema.contacts).where(where),
  ]);
  return { items, total: n, page, per };
}
export type ContactRow = Awaited<ReturnType<typeof listContacts>>["items"][number];

export async function getContactDetail(id: string) {
  return db.query.contacts.findFirst({
    where: eq(schema.contacts.id, id),
    with: {
      owner: { columns: schema.OWNER_COLUMNS },
      notes: { orderBy: desc(schema.notes.createdAt) },
      activities: { orderBy: desc(schema.activities.createdAt), limit: 150 },
      emails: { orderBy: desc(schema.emailLogs.createdAt) },
      syncEvents: { orderBy: desc(schema.syncEvents.createdAt) },
    },
  });
}
export type ContactDetail = NonNullable<Awaited<ReturnType<typeof getContactDetail>>>;

export async function listTeam() {
  const M = schema.teamMembers;
  return db.select({
    id: M.id, name: M.name, email: M.email, color: M.color, active: M.active, role: M.role, canLogin: M.canLogin, lastLoginAt: M.lastLoginAt, createdAt: M.createdAt,
    phone: M.phone, employeeCode: M.employeeCode, designationId: M.designationId, departmentId: M.departmentId, shiftId: M.shiftId,
    managerId: M.managerId, roleId: M.roleId, joinedOn: M.joinedOn,
  }).from(M).orderBy(M.createdAt);
}

export async function listMaster(kind?: string) {
  const I = schema.masterItems;
  return db.select().from(I).where(kind ? eq(I.kind, kind) : undefined).orderBy(I.kind, I.sort, I.name);
}

export async function listRoles() {
  return db.select().from(schema.roles).orderBy(schema.roles.createdAt);
}
